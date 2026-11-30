import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { performance } from "node:perf_hooks";
import { fileURLToPath } from "node:url";

async function observe(binding, count, groupCount) {
  const { NativeWatcher } = createRequire(import.meta.url)(fs.realpathSync(binding));
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "optional-dependencies-"));
  const groups = Array.from({ length: groupCount }, (_, i) => path.join(root, "group-" + i));
  for (const group of groups) fs.mkdirSync(group);
  const missing = Array.from({ length: count }, (_, i) => path.join(groups[i % groupCount], "optional-" + i + ".js"));
  const appeared = missing.at(-1);
  const start = Date.now() - 2000;
  fs.writeFileSync(appeared, "appeared after dependency collection");
  const watcher = new NativeWatcher({ aggregateTimeout: 5, followSymlinks: false });
  let timer;
  try {
    const began = performance.now();
    await new Promise((resolve, reject) => {
      timer = setTimeout(() => reject(new Error("The new dependency was never reported")), 60000);
      watcher.watch([[], []], [[], []], [missing, []], BigInt(start), (error, batch) => {
        if (error) reject(error);
        else if (batch.changedFiles.includes(appeared)) resolve();
      }, () => {});
    });
    const ms = +(performance.now() - began).toFixed(1);
    const entries = watcher.collectTimeInfoEntries().fileTimestamps;
    assert.equal(entries.missing.length, count - 1);
    assert.ok(entries.entries.some(row => row.path === appeared));
    return ms;
  } finally {
    clearTimeout(timer);
    await watcher.close();
    fs.rmSync(root, { recursive: true, force: true });
  }
}

if (process.argv[2] === "--one") {
  console.log(await observe(process.argv[3], Number(process.argv[4]), Number(process.argv[5])));
} else {
  const [base = "base/rspack.linux-x64-gnu.node", head = "head/rspack.linux-x64-gnu.node"] = process.argv.slice(2);
  const results = [];
  for (const [count, groups] of [[8192, 1], [32768, 1], [32768, 64]]) {
    const trials = { base: [], head: [] };
    for (const side of ["base", "head", "head", "base", "base", "head"]) {
      const output = execFileSync(process.execPath, [
        fileURLToPath(import.meta.url), "--one", side === "base" ? base : head, String(count), String(groups),
      ], { encoding: "utf8", timeout: 65000 });
      trials[side].push(Number(output.trim()));
    }
    const median = values => [...values].sort((a, b) => a - b)[1];
    const row = { count, groups, trials, baseMs: median(trials.base), headMs: median(trials.head) };
    results.push(row);
    console.log(JSON.stringify(row));
  }
  const [, flat, spread] = results;
  assert.ok(flat.headMs > flat.baseMs * 1.25, "Flat registration slowdown did not reproduce");
  assert.ok(flat.headMs > spread.headMs * 1.25, "Distribution control did not isolate the per-directory cost");
}
