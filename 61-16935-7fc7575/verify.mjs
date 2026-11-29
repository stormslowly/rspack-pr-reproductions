import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";

async function observe(binding) {
  const { NativeWatcher } = createRequire(import.meta.url)(
    fs.realpathSync(binding),
  );
  const root = fs.mkdtempSync(
    path.join(os.tmpdir(), "rspack-materialize-link-"),
  );
  const parent = path.join(root, "templates"),
    linkedTarget = path.join(root, "shared");
  const item = path.join(parent, "current"),
    staged = path.join(root, "staged");
  const checkpoint = path.join(root, "checkpoint"),
    mark = path.join(checkpoint, "marker");
  const ready = path.join(root, "ready"),
    sentinel = path.join(root, "sentinel");
  for (const dir of [parent, linkedTarget, staged, checkpoint])
    fs.mkdirSync(dir);
  fs.symlinkSync(linkedTarget, item, "dir");
  fs.lutimesSync(item, 1600000000, 1600000000);
  for (const file of [mark, ready, sentinel]) {
    fs.writeFileSync(file, "initial");
    fs.utimesSync(file, 1600000000, 1600000000);
  }
  fs.writeFileSync(path.join(staged, "template.txt"), "materialized");
  for (const dir of [parent, linkedTarget, checkpoint])
    fs.utimesSync(dir, 1600000000, 1600000000);
  fs.utimesSync(staged, 1600000900, 1600000900);

  const pause = new Int32Array(new SharedArrayBuffer(4));
  const changes = new Set(),
    raw = new Set();
  let replacing = false,
    seen = false,
    withdrawnBeforeDelivery = false,
    failure;
  const hasTimestamp = (file) =>
    watcher
      .collectTimeInfoEntries()
      .fileTimestamps.entries.some(
        (row) => row.path === file && row.timestamp != null,
      );
  const watcher = new NativeWatcher({
    aggregateTimeout: 25,
    followSymlinks: false,
    ignored(filename) {
      if (replacing && !seen && filename === item) {
        seen = true;
        // Neither queued withdrawal has any additions. Both can finish on
        // the owner thread while the real filesystem event is pending here.
        const end = Date.now() + 4000;
        while (hasTimestamp(mark) && Date.now() < end)
          Atomics.wait(pause, 0, 0, 2);
        withdrawnBeforeDelivery = !hasTimestamp(mark);
      }
      return false;
    },
  });
  const aggregate = (error, result) => {
    if (error) failure = error;
    else for (const file of result.changedFiles) changes.add(file);
  };
  const undelayed = (event) => raw.add(event.path);
  async function until(predicate, operation) {
    const end = Date.now() + 10000;
    while (!predicate()) {
      if (failure) throw failure;
      assert.ok(Date.now() < end, "Timed out waiting for " + operation);
      await delay(10);
    }
  }
  try {
    watcher.watch(
      [[item, sentinel], []],
      [[parent, item, checkpoint], []],
      [[ready], []],
      BigInt(Date.now()),
      aggregate,
      undelayed,
    );
    await until(
      () => hasTimestamp(ready) && hasTimestamp(mark),
      "initial registration",
    );
    await delay(100);
    changes.clear();
    raw.clear();
    replacing = true;
    fs.unlinkSync(item);
    fs.renameSync(staged, item);
    watcher.watch(
      [[], []],
      [[], [item]],
      [[], []],
      BigInt(Date.now()),
      aggregate,
      undelayed,
    );
    // The checkpoint context is unrelated to the fixture. Its removal
    // supplies an observable barrier behind the first watch update.
    watcher.watch(
      [[], []],
      [[], [checkpoint]],
      [[], []],
      BigInt(Date.now()),
      aggregate,
      undelayed,
    );
    await until(
      () => seen && !hasTimestamp(mark),
      "withdrawal and queued event",
    );
    assert.ok(withdrawnBeforeDelivery);
    await delay(120);
    fs.writeFileSync(sentinel, "edited");
    await until(() => changes.has(sentinel), "the independent edit");
    await delay(100);
    assert.ok(fs.lstatSync(item).isDirectory());
    return {
      rawReplacement: raw.has(item),
      parentChanged: changes.has(parent),
      sentinelChanged: changes.has(sentinel),
    };
  } finally {
    await watcher.close();
    fs.rmSync(root, { recursive: true, force: true });
  }
}

if (process.argv[2] === "--one") {
  console.log(JSON.stringify(await observe(process.argv[3])));
} else {
  const [base, head] = process.argv.slice(2);
  assert.ok(base && head, "usage: node verify.mjs BASE.node HEAD.node");
  const run = (binding) =>
    JSON.parse(
      execFileSync(
        process.execPath,
        [fileURLToPath(import.meta.url), "--one", binding],
        { encoding: "utf8", timeout: 30000 },
      ),
    );
  const result = { base: run(base), head: run(head) };
  console.log(JSON.stringify(result));
  assert.deepEqual(result.base, {
    rawReplacement: true,
    parentChanged: true,
    sentinelChanged: true,
  });
  assert.deepEqual(result.head, {
    rawReplacement: false,
    parentChanged: false,
    sentinelChanged: true,
  });
}
