import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { performance } from "node:perf_hooks";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";

async function observe(binary, directories, removals) {
  const { NativeWatcher } = createRequire(import.meta.url)(fs.realpathSync(binary));
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "watch-unrelated-removals-"));
  const src = path.join(root, "src");
  const scratch = path.join(root, "generated");
  fs.mkdirSync(src);
  fs.mkdirSync(scratch);
  const aged = (p) => {
    fs.writeFileSync(p, "original");
    fs.utimesSync(p, 1600000000, 1600000000);
    return p;
  };
  const deps = [];
  for (let i = 0; i < directories; i++) {
    const dir = path.join(src, "module-" + i);
    fs.mkdirSync(dir);
    deps.push(aged(path.join(dir, "source.js")));
  }
  deps.push(aged(path.join(scratch, "keep.js")));
  const deleted = [];
  for (let i = 0; i < removals; i++) deleted.push(aged(path.join(scratch, "temporary-" + i + ".js")));
  const ready = path.join(src, "ready.js");
  const idle = aged(path.join(src, "first-save.js"));
  const edit = aged(path.join(src, "next-save.js"));
  const startTime = BigInt(Date.now() - 100);
  fs.writeFileSync(ready, "ready");
  deps.push(ready, idle, edit);
  const watcher = new NativeWatcher({ aggregateTimeout: 5 });
  const changed = new Set();
  const reportedRemovals = new Set();
  let failure;
  async function waitFor(file) {
    const end = performance.now() + 60000;
    while (!changed.has(file)) {
      if (failure) throw failure;
      assert.ok(performance.now() < end, "watcher failed to report " + file);
      await delay(2);
    }
  }
  async function save(file) {
    const start = performance.now();
    fs.writeFileSync(file, "saved");
    await waitFor(file);
    return Math.round(performance.now() - start);
  }
  try {
    watcher.watch([deps, []], [[], []], [[], []], startTime, (error, batch) => {
      if (error) {
        failure = error;
      } else {
        for (const filename of batch.changedFiles) changed.add(filename);
        for (const filename of batch.removedFiles) reportedRemovals.add(filename);
      }
    }, () => {});
    await waitFor(ready);
    const idleMs = await save(idle);
    const deleteStart = performance.now();
    for (const file of deleted) fs.unlinkSync(file);
    const unlinkMs = Math.round(performance.now() - deleteStart);
    const afterDeletesMs = await save(edit);
    assert.ok(deleted.every(file => !changed.has(file) && !reportedRemovals.has(file)));
    return { idleMs, unlinkMs, afterDeletesMs };
  } finally {
    await watcher.close();
    fs.rmSync(root, { recursive: true, force: true });
  }
}

if (process.argv[2] === "--trial") {
  console.log(JSON.stringify(await observe(process.argv[3], Number(process.argv[4]), Number(process.argv[5]))));
} else {
  const [base = "../base/rspack.linux-x64-gnu.node", head = "../head/rspack.linux-x64-gnu.node"] = process.argv.slice(2);
  const script = fileURLToPath(import.meta.url);
  const sizes = (process.env.REGISTERED_DIRS ?? "1024,8192").split(",").map(Number);
  const removals = Number(process.env.REMOVED_FILES ?? 1024);
  const observations = [];
  for (const directories of sizes) {
    const rows = { base: [], head: [] };
    for (const [side, binary] of [["base", base], ["head", head], ["head", head], ["base", base]]) {
      const raw = execFileSync(process.execPath, [script, "--trial", fs.realpathSync(binary), String(directories), String(removals)],
        { encoding: "utf8", timeout: 120000 });
      rows[side].push(JSON.parse(raw));
    }
    console.log(JSON.stringify({ directories, removals, ...rows }));
    observations.push({ directories, ...rows });
  }
  const largest = observations.reduce((a, b) => a.directories > b.directories ? a : b);
  const average = rows => rows.reduce((total, row) => total + row.afterDeletesMs, 0) / rows.length;
  assert.ok(average(largest.head) > 2 * average(largest.base), "the post-cleanup delay did not reproduce");
}
