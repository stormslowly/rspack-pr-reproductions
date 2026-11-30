import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { performance } from "node:perf_hooks";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";

async function observe(binding, count, mode) {
  const root = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), "withdraw-resolver-misses-"));
  const context = path.join(root, "templates");
  const signals = path.join(root, "signals");
  fs.mkdirSync(context);
  fs.mkdirSync(signals);
  const groups = Array.from({ length: 32 }, (_, index) => path.join(context, "group-" + index));
  for (const group of groups) fs.mkdirSync(group);
  const missing = Array.from({ length: count }, (_, index) =>
    path.join(groups[index % groups.length], "optional-" + index + ".js"));
  const retained = path.join(groups[0], "active.txt");
  fs.writeFileSync(retained, "keep this dependency");
  fs.utimesSync(retained, 1600000000.125, 1600000000.125);
  const ready = [path.join(signals, "initial"), path.join(signals, "updated")];
  const start = Date.now() - 1000;
  for (const file of ready) {
    fs.writeFileSync(file, "ready");
  }

  let countCalls = false;
  let memberCalls = 0;
  let directoryCalls = 0;
  const options = { aggregateTimeout: 5, followSymlinks: false };
  if (mode === "empty-predicate") {
    options.ignored = () => false;
  } else if (mode !== "no-predicate") {
    options.ignored = name => {
      if (countCalls && name.startsWith(context + path.sep)) {
        if (name.endsWith(".js")) memberCalls++;
        else if (groups.includes(name)) directoryCalls++;
      }
      return false;
    };
  }
  const { NativeWatcher } = createRequire(import.meta.url)(fs.realpathSync(binding));
  const watcher = new NativeWatcher(options);
  function update(initial) {
    const marker = ready[initial ? 0 : 1];
    let timer;
    return new Promise((resolve, reject) => {
      timer = setTimeout(() => reject(new Error("Timed out waiting for " + marker)), 45000);
      watcher.watch(
        [initial ? [retained, marker] : [marker], []],
        [initial && mode !== "no-context" ? [context] : [], []],
        initial ? [missing, []] : [[], missing],
        BigInt(start),
        (err, batch) => {
          if (err) reject(err);
          else if (batch.changedFiles.includes(marker)) resolve(performance.now());
        },
        () => {},
      );
    }).finally(() => clearTimeout(timer));
  }
  try {
    await update(true);
    assert.equal(watcher.collectTimeInfoEntries().fileTimestamps.missing.length, count);
    await delay(70);
    countCalls = true;
    const began = performance.now();
    const elapsed = (await update(false)) - began;
    countCalls = false;
    const table = watcher.collectTimeInfoEntries().fileTimestamps;
    assert.equal(table.missing.length, 0);
    assert.ok(table.entries.some(row => row.path === retained && row.timestamp === 1600000000125));
    return { milliseconds: +elapsed.toFixed(2), memberCalls, directoryCalls };
  } finally {
    await watcher.close();
    fs.rmSync(root, { recursive: true, force: true });
  }
}

if (process.argv[2] === "--one") {
  console.log(JSON.stringify(await observe(process.argv[3], Number(process.argv[4]), process.argv[5])));
} else {
  const [base = "base/rspack.linux-x64-gnu.node", head = "head/rspack.linux-x64-gnu.node"] = process.argv.slice(2);
  const self = fileURLToPath(import.meta.url);
  for (const [count, mode] of [[256, "predicate"], [4096, "predicate"], [4096, "empty-predicate"], [4096, "no-predicate"], [4096, "no-context"]]) {
    const rows = { base: [], head: [] };
    const order = mode === "predicate" ? ["base", "head", "head", "base", "base", "head"] : ["base", "head"];
    for (const side of order) {
      const result = JSON.parse(execFileSync(process.execPath, [
        self, "--one", side === "base" ? base : head, String(count), mode,
      ], { encoding: "utf8", timeout: 60000 }));
      rows[side].push(result);
      const calls = side === "head" && mode === "predicate" ? count : 0;
      assert.equal(result.memberCalls, calls);
      assert.equal(result.directoryCalls, calls);
    }
    console.log(JSON.stringify({ count, mode, rows }));
    if (mode === "predicate" && count === 4096) {
      const median = side => rows[side].map(row => row.milliseconds).sort((a, b) => a - b)[1];
      assert.ok(median("head") > 2 * median("base"), "The withdrawal slowdown did not reproduce");
    }
  }
}
