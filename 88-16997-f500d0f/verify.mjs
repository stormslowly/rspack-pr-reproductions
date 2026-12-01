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
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), "initial-context-scan-"));
  const project = path.join(temp, "project");
  const context = path.join(project, "templates");
  const pages = path.join(context, "pages");
  const signals = path.join(temp, "signals");
  fs.mkdirSync(pages, { recursive: true });
  fs.mkdirSync(signals);
  const files = ["one.html", "two.html"].map(name => path.join(pages, name));
  const oldTime = 1600000000;
  for (const file of files) {
    fs.writeFileSync(file, "before");
    fs.utimesSync(file, oldTime, oldTime);
  }
  for (const dir of [pages, context]) fs.utimesSync(dir, oldTime, oldTime);
  const missing = path.join(project, "generated", "optional.js");
  const ready = path.join(signals, "ready.js");
  const barrier = path.join(signals, "barrier.js");
  fs.writeFileSync(barrier, "old");
  fs.utimesSync(barrier, oldTime, oldTime);
  // Let directory birthtimes predate the watch even with two-second timestamp rounding.
  await delay(2150);
  const start = BigInt(Date.now());
  fs.writeFileSync(ready, "ready");

  let firstScanned;
  let watchedDuringSave;
  const watcher = new NativeWatcher({
    aggregateTimeout: 5,
    ignored(entry) {
      if (files.includes(entry)) {
        if (!firstScanned) firstScanned = entry;
        else if (entry !== firstScanned && watchedDuringSave === undefined) {
          watchedDuringSave = isWatched(pages);
          fs.writeFileSync(firstScanned, "saved during scan");
        }
      }
      return false;
    },
  });
  const changed = new Set();
  try {
    watcher.watch([[ready, barrier], []], [[context], []], [[missing], []], start,
      (error, batch) => {
        if (error) throw error;
        for (const file of batch.changedFiles) changed.add(file);
      }, () => {});
    await waitFor(() => changed.has(ready), "the completed scan");
    assert.equal(fs.readFileSync(firstScanned, "utf8"), "saved during scan");
    assert.ok(isWatched(pages), "both revisions must cover the directory after registration");
    fs.writeFileSync(barrier, "drain earlier events");
    await waitFor(() => changed.has(barrier), "independent edit after registration");
    const contextReported = changed.has(context);
    const observed = watcher.collectTimeInfoEntries().fileTimestamps.entries.find(row => row.path === firstScanned);
    assert.ok(observed, "the initial scan must have indexed the edited template");
    const snapshotCurrent = Math.abs(observed.timestamp - fs.statSync(firstScanned).mtimeMs) < 2;
    changed.clear();
    fs.writeFileSync(firstScanned, "saved after registration");
    await waitFor(() => changed.has(context), "a later save after registration");
    return { watchedDuringSave, contextReported, snapshotCurrent, nextSaveReported: changed.has(context) };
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
    assert.equal(result.watchedDuringSave, side === "base");
    assert.equal(result.contextReported, side === "base");
    assert.equal(result.snapshotCurrent, side === "base");
    assert.ok(result.nextSaveReported);
  }
}
