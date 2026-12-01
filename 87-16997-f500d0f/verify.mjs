import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";

async function waitFor(condition, description) {
  const deadline = Date.now() + 8000;
  while (!condition()) {
    assert.ok(Date.now() < deadline, "Timed out waiting for " + description);
    await delay(10);
  }
}

function isWatched(directory) {
  const inode = fs.statSync(directory, { bigint: true }).ino.toString(16);
  for (const fd of fs.readdirSync("/proc/self/fd")) {
    try {
      if (!fs.readlinkSync("/proc/self/fd/" + fd).includes("inotify")) continue;
      const info = fs.readFileSync("/proc/self/fdinfo/" + fd, "utf8");
      if (info.split("\n").some(line => line.startsWith("inotify ") && line.includes(" ino:" + inode + " "))) return true;
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
    }
  }
  return false;
}

async function observe(binary) {
  const { NativeWatcher } = createRequire(import.meta.url)(fs.realpathSync(binary));
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), "linked-context-"));
  const source = path.join(temp, "source");
  const context = path.join(temp, "workspace");
  const signals = path.join(temp, "signals");
  for (const dir of [source, context, signals]) fs.mkdirSync(dir);
  fs.symlinkSync(source, path.join(context, "linked-src"), "dir");
  const file = path.join(source, "entry.js");
  const ready = path.join(signals, "ready.js");
  const rewatched = path.join(signals, "rewatched.js");
  const barrier = path.join(signals, "barrier.js");
  for (const p of [file, ready, rewatched, barrier]) fs.writeFileSync(p, "initial");
  for (const p of [file, barrier]) fs.utimesSync(p, 1600000000, 1600000000);
  const start = BigInt(Date.now() - 2000);
  const watcher = new NativeWatcher({ followSymlinks: true, aggregateTimeout: 5 });
  const changed = new Set();
  function watch(files, directories) {
    watcher.watch(files, directories, [[], []], start, (error, batch) => {
      if (error) throw error;
      for (const p of batch.changedFiles) changed.add(p);
    }, () => {});
  }
  try {
    watch([[file, ready, barrier], []], [[context], []]);
    await waitFor(() => changed.has(ready), "first registration");
    assert.ok(isWatched(source), "both revisions must start with a watch on the source directory");
    watch([[rewatched], []], [[], [context]]);
    await waitFor(() => changed.has(rewatched), "context withdrawal");
    changed.clear();
    const sourceStillWatched = isWatched(source);
    fs.writeFileSync(file, "updated source");
    await delay(100);
    fs.writeFileSync(barrier, "independent edit");
    await waitFor(() => changed.has(barrier), "independent edit after the source edit");
    return {
      sourceStillWatched,
      fileReported: changed.has(file),
      independentEditReported: changed.has(barrier),
    };
  } finally {
    await watcher.close();
    fs.rmSync(temp, { recursive: true, force: true });
  }
}

if (process.argv[2] === "--one") {
  console.log(JSON.stringify(await observe(process.argv[3])));
} else {
  const [base = "base/rspack.linux-x64-gnu.node", head = "head/rspack.linux-x64-gnu.node"] = process.argv.slice(2);
  for (const [side, binary] of [["base", base], ["head", head], ["head", head], ["base", base]]) {
    const output = execFileSync(process.execPath, [fileURLToPath(import.meta.url), "--one", binary], {
      encoding: "utf8", timeout: 30000,
    });
    const result = JSON.parse(output);
    console.log(side, result);
    assert.equal(result.sourceStillWatched, side === "base");
    assert.equal(result.fileReported, side === "base");
    assert.equal(result.independentEditReported, true);
  }
}
