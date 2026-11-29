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
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "rspack-retarget-"));
  const parent = path.join(root, "templates");
  const targetA = path.join(root, "target-a"),
    targetB = path.join(root, "target-b");
  const link = path.join(parent, "current"),
    staged = path.join(root, "staged");
  const markerDir = path.join(root, "markers");
  const first = path.join(markerDir, "first"),
    second = path.join(markerDir, "second"),
    sentinel = path.join(markerDir, "sentinel");
  for (const dir of [parent, targetA, targetB, markerDir]) fs.mkdirSync(dir);
  fs.symlinkSync(targetA, link, "dir");
  fs.symlinkSync(targetB, staged, "dir");
  fs.lutimesSync(link, 1600000000, 1600000000);
  fs.lutimesSync(staged, 1600000900, 1600000900);
  for (const file of [first, second, sentinel]) {
    fs.writeFileSync(file, "initial");
    fs.utimesSync(file, 1600000000, 1600000000);
  }
  for (const dir of [parent, targetA, targetB, markerDir])
    fs.utimesSync(dir, 1600000000, 1600000000);

  const changed = new Set(),
    raw = new Set();
  let withdrawing = false,
    moved = false,
    eventSeen = false,
    finishedBeforeDelivery = false,
    failure;
  const pause = new Int32Array(new SharedArrayBuffer(4));
  const timestamps = () =>
    watcher.collectTimeInfoEntries().fileTimestamps.entries;
  const hasMarker = (marker) =>
    timestamps().some((row) => row.path === marker && row.timestamp != null);
  const watcher = new NativeWatcher({
    aggregateTimeout: 25,
    followSymlinks: false,
    ignored(filename) {
      // The new missing marker reaches this callback during the second watch update.
      if (withdrawing && !moved && filename === second) {
        fs.renameSync(staged, link);
        moved = true;
      } else if (moved && !eventSeen && filename === link) {
        eventSeen = true;
        const end = Date.now() + 3000;
        while (!hasMarker(second) && Date.now() < end)
          Atomics.wait(pause, 0, 0, 2);
        finishedBeforeDelivery = hasMarker(second);
      }
      return false;
    },
  });
  const aggregate = (error, result) => {
    if (error) failure = error;
    else for (const file of result.changedFiles) changed.add(file);
  };
  const undelayed = (event) => raw.add(event.path);
  async function until(check, operation) {
    const deadline = Date.now() + 10000;
    while (!check()) {
      if (failure) throw failure;
      if (Date.now() >= deadline)
        throw new Error("Timed out waiting for " + operation);
      await delay(10);
    }
  }
  try {
    watcher.watch(
      [[sentinel], []],
      [[parent, link], []],
      [[first], []],
      BigInt(Date.now()),
      aggregate,
      undelayed,
    );
    await until(() => hasMarker(first), "the initial scan");
    await delay(100);
    assert.ok(
      timestamps().some(
        (row) => row.path === link && row.timestamp === 1600000000000,
      ),
    );
    changed.clear();
    raw.clear();
    withdrawing = true;
    watcher.watch(
      [[], []],
      [[], [link]],
      [[second], []],
      BigInt(Date.now()),
      aggregate,
      undelayed,
    );
    await until(
      () => eventSeen && hasMarker(second),
      "the retarget and the second scan",
    );
    assert.ok(finishedBeforeDelivery);
    await delay(80);
    fs.writeFileSync(sentinel, "edited");
    await until(() => changed.has(sentinel), "the independent sentinel edit");
    await delay(100);
    assert.equal(fs.readlinkSync(link), targetB);
    assert.ok(
      timestamps().some(
        (row) => row.path === link && row.timestamp === 1600000900000,
      ),
    );
    return {
      rawLink: raw.has(link),
      parentChanged: changed.has(parent),
      sentinelChanged: changed.has(sentinel),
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
    rawLink: true,
    parentChanged: true,
    sentinelChanged: true,
  });
  assert.deepEqual(result.head, {
    rawLink: false,
    parentChanged: false,
    sentinelChanged: true,
  });
}
