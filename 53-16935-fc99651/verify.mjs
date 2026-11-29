import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";

async function observe(binding) {
  const root = fs.mkdtempSync(
    path.join(os.tmpdir(), "rspack-directory-chmod-"),
  );
  const stage = path.join(root, "stage");
  const dependency = path.join(root, "generated");
  const ready = path.join(root, "ready");
  const sentinel = path.join(root, "sentinel.js");
  const { NativeWatcher } = createRequire(import.meta.url)(
    path.resolve(binding),
  );
  const watcher = new NativeWatcher({ aggregateTimeout: 25 });
  const changed = new Set();
  let failure;

  async function until(predicate, operation) {
    const deadline = Date.now() + 10000;
    while (!predicate()) {
      if (failure) throw failure;
      if (Date.now() >= deadline)
        throw new Error("Timed out waiting for " + operation);
      await delay(10);
    }
  }

  try {
    fs.mkdirSync(stage);
    fs.utimesSync(stage, 1600000000, 1600000000);
    for (const file of [ready, sentinel]) {
      fs.writeFileSync(file, "initial");
      fs.utimesSync(file, 1600000000, 1600000000);
    }
    watcher.watch(
      [[sentinel], []],
      [[], []],
      [[ready, dependency], []],
      BigInt(Date.now()),
      (error, result) => {
        if (error) {
          failure = error;
          return;
        }
        for (const item of result.changedFiles) changed.add(item);
      },
      () => {},
    );
    await until(
      () =>
        watcher
          .collectTimeInfoEntries()
          .fileTimestamps.entries.some((row) => row.path === ready),
      "registration",
    );
    fs.renameSync(stage, dependency);
    await until(() => changed.has(dependency), "the directory appearance");
    await delay(150);
    changed.clear();

    const before = fs.statSync(dependency, { bigint: true });
    fs.chmodSync(dependency, Number(before.mode & 0o777n));
    await delay(150);
    fs.writeFileSync(sentinel, "edited");
    await until(() => changed.has(sentinel), "the real sentinel edit");
    await delay(100);
    const after = fs.statSync(dependency, { bigint: true });
    return {
      sameMtime: before.mtimeNs === after.mtimeNs,
      sameMode: before.mode === after.mode,
      directoryChanged: changed.has(dependency),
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
  const expected = {
    sameMtime: true,
    sameMode: true,
    directoryChanged: false,
    sentinelChanged: true,
  };
  assert.deepEqual(result.base, expected);
  assert.deepEqual(result.head, { ...expected, directoryChanged: true });
}
