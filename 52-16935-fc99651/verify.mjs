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
    path.resolve(binding),
  );
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "rspack-context-cycle-"));
  const parent = path.join(root, "assets");
  const dependency = path.join(parent, "generated");
  const staging = path.join(root, "staging");
  const markers = [0, 1, 2].map((n) => path.join(root, "cycle-" + n));
  const watcher = new NativeWatcher({ aggregateTimeout: 25 });
  let failure;

  async function watch(
    addedContexts,
    removedContexts,
    addedMisses,
    marker,
    start = BigInt(Date.now()),
  ) {
    watcher.watch(
      [[], []],
      [addedContexts, removedContexts],
      [[...addedMisses, marker], []],
      start,
      (error) => {
        if (error) failure = error;
      },
      () => {},
    );
    // Each marker lives outside the context. Its timestamp becomes available
    // when the missing-dependency scan runs after this cycle's context scan.
    const deadline = Date.now() + 10000;
    while (Date.now() < deadline) {
      if (failure) throw failure;
      const table = watcher.collectTimeInfoEntries().fileTimestamps;
      if (
        table.entries.some(
          (row) => row.path === marker && row.timestamp != null,
        )
      ) {
        return {
          present: table.entries.some((row) => row.path === dependency),
          missing: table.missing.includes(dependency),
        };
      }
      await delay(10);
    }
    throw new Error("Watch cycle did not finish");
  }

  try {
    fs.mkdirSync(parent);
    fs.mkdirSync(staging);
    for (const marker of markers) {
      fs.writeFileSync(marker, "marker");
      fs.utimesSync(marker, 1600000000, 1600000000);
    }
    fs.utimesSync(staging, 1600000000, 1600000000);
    // The context scanner also checks birth time. Exclude creation events
    // from the three subsequent watch cycles.
    await delay(2100);
    const start = BigInt(Date.now());
    assert.equal(fs.existsSync(dependency), false);
    // The build observed a missing path. A staged directory arrives before
    // the watch is installed, so the first scan must discover it.
    fs.renameSync(staging, dependency);
    return {
      before: await watch([], [], [dependency], markers[0], start),
      during: await watch([parent], [], [], markers[1]),
      after: await watch([], [parent], [], markers[2]),
      onDisk: fs.statSync(dependency).isDirectory(),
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
  const present = { present: true, missing: false };
  assert.deepEqual(result.base, {
    before: present,
    during: present,
    after: present,
    onDisk: true,
  });
  assert.deepEqual(result.head, {
    before: present,
    during: present,
    after: { present: false, missing: true },
    onDisk: true,
  });
}
