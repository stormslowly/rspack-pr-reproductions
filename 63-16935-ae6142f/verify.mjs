import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { performance } from "node:perf_hooks";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);

function makeFixture(root, removedCount, retainedCount) {
  const optional = Array.from({ length: removedCount }, (_, i) =>
    path.join(root, "optional-" + i),
  );
  const retained = Array.from({ length: retainedCount }, (_, i) =>
    path.join(root, "package-" + i),
  );
  for (const directory of retained) fs.mkdirSync(directory);
  const signals = path.join(root, "signals");
  fs.mkdirSync(signals);
  const ready = path.join(signals, "initial");
  const updated = path.join(signals, "updated");
  fs.writeFileSync(ready, "initial");
  fs.writeFileSync(updated, "updated");
  return { optional, retained, ready, updated };
}

async function observe(backend, removedCount, retainedCount) {
  const startTime = Date.now() - 100;
  const useWatchpack = backend === "watchpack";
  if (useWatchpack) assert.equal(require("watchpack/package.json").version, "2.6.4");
  const options = { aggregateTimeout: 5, followSymlinks: false };
  const watcher = useWatchpack
    ? new (require("watchpack"))(options)
    : new (require(fs.realpathSync(backend)).NativeWatcher)(options);
  const root = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), "withdraw-contexts-"));
  const { optional, retained, ready, updated } = makeFixture(root, removedCount, retainedCount);
  const initialRemovals = new Set();
  let initialFileReported = false;
  let phase = "initial";
  let finish, fail;
  function nextEvent() {
    let timer;
    return new Promise((resolve, reject) => {
      finish = resolve;
      fail = reject;
      timer = setTimeout(() => reject(new Error("Timed out during " + phase)), 90000);
    }).finally(() => clearTimeout(timer));
  }

  function onBatch(changes, removals) {
    if (phase === "initial") {
      for (const name of removals) initialRemovals.add(name);
      for (const name of changes) if (name === ready) initialFileReported = true;
      if (initialFileReported && initialRemovals.size === removedCount) finish();
      return;
    }
    const expected = phase === "withdraw" ? updated : retained[0];
    for (const name of changes) {
      if (name === expected) finish(performance.now());
    }
  }
  if (useWatchpack) watcher.on("aggregated", onBatch);

  function watch(initial) {
    if (useWatchpack) {
      watcher.watch({
        files: initial ? [ready] : [ready, updated],
        directories: initial ? [...optional, ...retained] : retained,
        missing: [],
        startTime,
      });
    } else {
      watcher.watch(
        [initial ? [ready] : [updated], []],
        initial ? [[...optional, ...retained], []] : [[], optional],
        [[], []],
        BigInt(startTime),
        (error, batch) => {
          if (error) fail(error);
          else onBatch(batch.changedFiles, batch.removedFiles);
        },
        () => {},
      );
    }
  }

  try {
    const initialized = nextEvent();
    watch(true);
    await initialized;
    assert.ok(optional.every((name) => initialRemovals.has(name)));
    await delay(150);
    phase = "withdraw";
    const confirmation = nextEvent();
    const started = performance.now();
    watch(false);
    const milliseconds = (await confirmation) - started;

    phase = "retained";
    const edit = nextEvent();
    fs.writeFileSync(path.join(retained[0], "still-watched.txt"), "edited");
    await edit;
    return Number(milliseconds.toFixed(2));
  } finally {
    await watcher.close();
    fs.rmSync(root, { recursive: true, force: true });
  }
}

if (process.argv[2] === "--one") {
  const [, , , backend, removed, retained = removed] = process.argv;
  console.log(await observe(backend, Number(removed), Number(retained)));
} else {
  const [base, head] = process.argv.slice(2);
  assert.ok(base && head, "node verify.mjs BASE.node HEAD.node");
  const backends = { base, head, watchpack: "watchpack" };
  for (const size of [256, 1024]) {
    const samples = { base: [], head: [], watchpack: [] };
    for (const order of [
      ["base", "head", "watchpack"],
      ["watchpack", "base", "head"],
      ["head", "watchpack", "base"],
    ]) {
      for (const name of order) {
        const output = execFileSync(process.execPath, [
          fileURLToPath(import.meta.url), "--one", backends[name], String(size),
        ], { encoding: "utf8", timeout: 120000 });
        samples[name].push(Number(output.trim()));
      }
    }
    const median = (values) => [...values].sort((a, b) => a - b)[1];
    const medians = Object.fromEntries(
      Object.entries(samples).map(([name, runs]) => [name, median(runs)]),
    );
    console.log(JSON.stringify({ removed: size, retained: size, samples, medians }));
    if (size === 1024) {
      assert.ok(medians.head > 4 * medians.base, "The large withdrawal did not reproduce the native regression");
      assert.ok(medians.head > 4 * medians.watchpack, "The large withdrawal was comparable to Watchpack");
    }
  }
}
