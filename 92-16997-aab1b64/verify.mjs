import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { performance } from "node:perf_hooks";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";

function watchedInodes() {
  const inodes = new Set();
  for (const fd of fs.readdirSync("/proc/self/fdinfo")) {
    try {
      const info = fs.readFileSync("/proc/self/fdinfo/" + fd, "utf8");
      for (const m of info.matchAll(/^inotify wd:\w+ ino:(\w+)/gm)) inodes.add(m[1]);
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
    }
  }
  return inodes;
}

async function observe(binary, count, sparse) {
  const { NativeWatcher } = createRequire(import.meta.url)(fs.realpathSync(binary));
  const fixture = fs.mkdtempSync(path.join(os.tmpdir(), "rspack-bulk-watch-"));
  const data = path.join(fixture, "data");
  const signals = path.join(fixture, "signals");
  fs.mkdirSync(data);
  fs.mkdirSync(signals);
  const files = [];
  const dirInodes = [];
  for (let i = 0; i < count; i++) {
    const dir = path.join(data, "module-" + i);
    const file = path.join(dir, "entry.js");
    fs.mkdirSync(dir);
    fs.writeFileSync(file, "initial");
    fs.utimesSync(file, 1600000000, 1600000000);
    files.push(file);
    dirInodes.push(fs.statSync(dir, { bigint: true }).ino.toString(16));
  }
  const marker = path.join(signals, "ready.js");
  const missing = path.join(data, "generated", "nested", "entry.js");
  const startTime = BigInt(Date.now() - 100);
  fs.writeFileSync(marker, "ready");
  const watcher = new NativeWatcher({ aggregateTimeout: 5 });
  const observed = new Set();
  let error;
  async function waitFor(file) {
    const deadline = performance.now() + 90000;
    while (!observed.has(file)) {
      if (error) throw error;
      assert.ok(performance.now() < deadline, "watcher failed to report " + file);
      await delay(2);
    }
  }

  try {
    const inputs = sparse ? [marker] : [marker, ...files];
    const started = performance.now();
    watcher.watch([inputs, []], [[], []], [sparse ? [missing] : [], []], startTime, (err, batch) => {
      if (err) error = err;
      else for (const value of batch.changedFiles) observed.add(value);
    }, () => {});
    await waitFor(marker);
    const registrationMs = Math.round(performance.now() - started);
    const watches = watchedInodes();
    const childWatches = dirInodes.filter(ino => watches.has(ino)).length;
    if (sparse) {
      fs.mkdirSync(path.dirname(missing), { recursive: true });
      fs.writeFileSync(missing, "generated");
      await waitFor(missing);
    } else {
      assert.equal(childWatches, count, "both versions must have installed every file's parent");
      fs.writeFileSync(files.at(-1), "updated");
      await waitFor(files.at(-1));
    }
    return { registrationMs, childWatches, editDelivered: true };
  } finally {
    await watcher.close();
    fs.rmSync(fixture, { recursive: true, force: true });
  }
}

if (process.argv[2] === "--trial") {
  console.log(JSON.stringify(await observe(process.argv[3], Number(process.argv[4]), process.argv[5] === "sparse")));
} else {
  const [base = "../base/rspack.linux-x64-gnu.node", head = "../head/rspack.linux-x64-gnu.node", previous] = process.argv.slice(2);
  const script = fileURLToPath(import.meta.url);
  const run = (binary, count, mode) => JSON.parse(execFileSync(process.execPath,
    [script, "--trial", fs.realpathSync(binary), String(count), mode], { encoding: "utf8", timeout: 120000 }));
  for (const [side, binary] of [["base", base], ["head", head]]) {
    const row = run(binary, 1024, "sparse");
    console.log(JSON.stringify({ mode: "sparse", side, ...row }));
    assert.equal(row.childWatches, side === "head" ? 0 : 1024);
  }
  const counts = (process.env.FILE_COUNTS ?? "4096,32768").split(",").map(Number);
  const ratios = [];
  for (const count of counts) {
    const rows = { base: [], head: [], previous: [] };
    const trials = [["base", base], ["head", head]];
    if (previous) trials.push(["previous", previous], ["previous", previous]);
    trials.push(["head", head], ["base", base]);
    for (const [side, binary] of trials) rows[side].push(run(binary, count, "files").registrationMs);
    const total = values => values.reduce((sum, value) => sum + value, 0);
    const ratio = total(rows.head) / total(rows.base);
    ratios.push({ count, ratio });
    console.log(JSON.stringify({ mode: "files", count, ...rows, ratio }));
  }
  const largest = ratios.reduce((a, b) => a.count > b.count ? a : b);
  assert.ok(largest.ratio > 1.25, "the bulk file-registration regression did not reproduce");
}
