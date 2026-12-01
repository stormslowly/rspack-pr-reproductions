import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { performance } from "node:perf_hooks";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";

async function observe(binary, directories, fileCount, rename) {
  const { NativeWatcher } = createRequire(import.meta.url)(fs.realpathSync(binary));
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "watch-unrelated-fileCount-"));
  const src = path.join(root, "src");
  const scratch = path.join(root, "generated");
  fs.mkdirSync(src);
  fs.mkdirSync(scratch);
  const aged = (p) => {
    fs.writeFileSync(p, "original");
    fs.utimesSync(p, 1600000000, 1600000000);
    return p;
  };
  const data = path.join(root, "data");
  const context = path.join(data, "templates");
  fs.mkdirSync(context, { recursive: true });
  const deps = [];
  for (let i = 0; i < directories; i++) {
    const dir = path.join(context, "module-" + i);
    fs.mkdirSync(dir);
  }
  deps.push(aged(path.join(scratch, "keep.js")));
  const temporaryFiles = [];
  for (let i = 0; i < fileCount; i++) temporaryFiles.push(aged(path.join(scratch, "temporary-" + i + ".js")));
  const ready = path.join(src, "ready.js");
  const idle = aged(path.join(src, "first-save.js"));
  const edit = aged(path.join(src, "next-save.js"));
  await delay(2150);
  const startTime = BigInt(Date.now() - 1);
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
    watcher.watch([deps, []], [[context], []], [[path.join(data, "missing", "optional.js")], []], startTime, (error, batch) => {
      if (error) {
        failure = error;
      } else {
        for (const filename of batch.changedFiles) changed.add(filename);
        for (const filename of batch.removedFiles) reportedRemovals.add(filename);
      }
    }, () => {});
    await waitFor(ready);
    const idleMs = await save(idle);
    const operationStart = performance.now();
    for (const file of temporaryFiles) {
      if (rename) fs.renameSync(file, file + ".ready");
      else fs.unlinkSync(file);
    }
    const operationMs = Math.round(performance.now() - operationStart);
    const afterOpsMs = await save(edit);
    assert.ok(temporaryFiles.every(file => !changed.has(file) && !reportedRemovals.has(file)));
    return { idleMs, operationMs, afterOpsMs };
  } finally {
    await watcher.close();
    fs.rmSync(root, { recursive: true, force: true });
  }
}

if (process.argv[2] === "--trial") {
  console.log(JSON.stringify(await observe(process.argv[3], Number(process.argv[4]), Number(process.argv[5]), process.argv[6] === "rename")));
} else {
  const [base = "../base/rspack.linux-x64-gnu.node", head = "../head/rspack.linux-x64-gnu.node"] = process.argv.slice(2);
  const script = fileURLToPath(import.meta.url);
  const sizes = (process.env.CONTEXT_DIRS ?? "1024,4096").split(",").map(Number);
  const fileCount = Number(process.env.FILE_OPERATIONS ?? 512);
  const results = [];
  for (const directories of sizes) {
    for (const operation of ["unlink", "rename"]) {
      const rows = { base: [], head: [] };
      for (const [side, binary] of [["base", base], ["head", head], ["head", head], ["base", base]]) {
        const raw = execFileSync(process.execPath, [script, "--trial", fs.realpathSync(binary), String(directories), String(fileCount), operation],
          { encoding: "utf8", timeout: 120000 });
        rows[side].push(JSON.parse(raw));
      }
      const row = { directories, fileCount, operation, ...rows };
      console.log(JSON.stringify(row));
      if (operation === "rename") results.push(row);
    }
  }
  const largest = results.reduce((a, b) => a.directories > b.directories ? a : b);
  const mean = rows => rows.reduce((sum, row) => sum + row.afterOpsMs, 0) / rows.length;
  assert.ok(mean(largest.head) > 2 * mean(largest.base), "the post-rename delay did not reproduce");
}
