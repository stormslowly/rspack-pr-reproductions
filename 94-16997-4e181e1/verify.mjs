import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { performance } from "node:perf_hooks";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";

function kernelInodes() {
  const result = new Set();
  for (const fd of fs.readdirSync("/proc/self/fdinfo")) {
    try {
      const info = fs.readFileSync("/proc/self/fdinfo/" + fd, "utf8");
      for (const m of info.matchAll(/^inotify wd:\w+ ino:(\w+)/gm)) result.add(m[1]);
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
    }
  }
  return result;
}

async function observe(binary, pairs, shared) {
  const { NativeWatcher } = createRequire(import.meta.url)(fs.realpathSync(binary));
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "watch-alias-scan-"));
  const context = path.join(root, "data", "templates");
  const store = path.join(root, "store");
  const signals = path.join(root, "signals");
  fs.mkdirSync(context, { recursive: true });
  fs.mkdirSync(store);
  fs.mkdirSync(signals);
  const physical = [];
  for (let i = 0; i < pairs * 2; i++) {
    const target = path.join(store, "pkg-" + (shared ? Math.floor(i / 2) : i));
    if (!shared || i % 2 === 0) {
      fs.mkdirSync(target);
      physical.push(target);
    }
    fs.symlinkSync(target, path.join(context, "link-" + i), "dir");
  }
  const ready = path.join(signals, "ready.js");
  const missing = path.join(root, "data", "unbuilt", "optional.js");
  await delay(2150);
  const startedAt = BigInt(Date.now() - 1);
  fs.writeFileSync(ready, "ready");
  const watcher = new NativeWatcher({ followSymlinks: true, aggregateTimeout: 5 });
  const changed = new Set();
  let failure;
  async function waitFor(file) {
    const deadline = performance.now() + 90000;
    while (!changed.has(file)) {
      if (failure) throw failure;
      assert.ok(performance.now() < deadline, "timed out waiting for " + file);
      await delay(3);
    }
  }
  try {
    const start = performance.now();
    watcher.watch([[ready], []], [[context], []], [[missing], []], startedAt, (error, batch) => {
      if (error) failure = error;
      else for (const name of batch.changedFiles) changed.add(name);
    }, () => {});
    await waitFor(ready);
    const readyMs = Math.round(performance.now() - start);
    const watched = kernelInodes();
    const covered = physical.filter(dir => watched.has(fs.statSync(dir, { bigint: true }).ino.toString(16))).length;
    assert.equal(covered, physical.length, "both revisions must cover all physical targets");
    changed.clear();
    fs.writeFileSync(path.join(physical.at(-1), "saved.txt"), "updated");
    await waitFor(context);
    return { readyMs, covered, saveReported: true };
  } finally {
    await watcher.close();
    fs.rmSync(root, { recursive: true, force: true });
  }
}

if (process.argv[2] === "--trial") {
  console.log(JSON.stringify(await observe(process.argv[3], Number(process.argv[4]), process.argv[5] === "shared")));
} else {
  const [base = "../base/rspack.linux-x64-gnu.node", head = "../head/rspack.linux-x64-gnu.node"] = process.argv.slice(2);
  const script = fileURLToPath(import.meta.url);
  const sizes = (process.env.ALIAS_PAIRS ?? "512,2048,4096").split(",").map(Number);
  const sharedRatios = [];
  for (const pairs of sizes) {
    for (const mode of ["distinct", "shared"]) {
      const times = { base: [], head: [] };
      for (const [side, binary] of [["base", base], ["head", head], ["head", head], ["base", base]]) {
        const row = JSON.parse(execFileSync(process.execPath, [script, "--trial", fs.realpathSync(binary), String(pairs), mode],
          { encoding: "utf8", timeout: 120000 }));
        times[side].push(row.readyMs);
      }
      const ratio = (times.head[0] + times.head[1]) / (times.base[0] + times.base[1]);
      console.log(JSON.stringify({ pairs, mode, ...times, ratio }));
      if (mode === "shared") sharedRatios.push({ pairs, ratio });
    }
  }
  const largest = sharedRatios.reduce((a, b) => a.pairs > b.pairs ? a : b);
  assert.ok(largest.ratio > 1.5, "the alias registration regression did not reproduce");
}
