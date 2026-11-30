import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const oldSeconds = 1600000000;

async function observe(binding, mode) {
  const root = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), "release-context-"));
  const parent = path.join(root, "templates");
  const workspace = path.join(root, "workspace");
  const signals = path.join(root, "signals");
  const subtree = path.join(parent, "parts");
  for (const dir of [parent, workspace, signals]) fs.mkdirSync(dir);
  if (mode === "linked") fs.symlinkSync(workspace, subtree, "dir");
  else fs.mkdirSync(subtree);
  const file = path.join(subtree, "theme.txt");
  const physical = mode === "linked" ? path.join(workspace, "theme.txt") : file;
  fs.writeFileSync(physical, "cached template");
  fs.utimesSync(physical, oldSeconds, oldSeconds);
  const markers = Array.from({ length: 5 }, (_, i) => path.join(signals, "ready-" + i));
  for (const marker of markers) fs.writeFileSync(marker, "ready");

  const { NativeWatcher } = require(fs.realpathSync(binding));
  const options = { aggregateTimeout: 5, followSymlinks: false };
  if (mode === "excluded") {
    options.ignored = pathname => pathname === subtree;
  }
  const watcher = new NativeWatcher(options);
  async function update(n, addedFiles, removedFiles, addedDirs, removedDirs, addedMissing = []) {
    const marker = markers[n];
    const now = new Date();
    fs.utimesSync(marker, now, now);
    let timer;
    try {
      await new Promise((resolve, reject) => {
        timer = setTimeout(() => reject(new Error("Watch registration did not finish at step " + n)), 10000);
        watcher.watch([[...addedFiles, marker], removedFiles], [addedDirs, removedDirs], [addedMissing, []],
          BigInt(Date.now() - 2000), (err, batch) => {
            if (err) reject(err);
            else if (batch.changedFiles.includes(marker)) resolve();
          }, () => {});
      });
    } finally {
      clearTimeout(timer);
    }
  }
  function getFileEntry() {
    const { entries, missing } = watcher.collectTimeInfoEntries().fileTimestamps;
    if (missing.includes(file)) return null;
    const row = entries.find(item => item.path === file);
    return row ? row.timestamp ?? "existence only" : "unlisted";
  }
  try {
    await update(0, [file], [], [parent], []);
    const registered = getFileEntry();
    assert.equal(registered, oldSeconds * 1000);
    await update(1, [], [file], [], []);
    const parentOnly = getFileEntry();
    await update(2, [], [], [], [parent]);
    assert.equal(getFileEntry(), "unlisted");
    fs.unlinkSync(physical);
    await update(3, [], [], [], [], [file]);
    await delay(75);
    const missing = getFileEntry();
    await update(4, [], [], [], []);
    const followingWatch = getFileEntry();
    return { registered, parentOnly, fileExists: fs.existsSync(file), missing, followingWatch };
  } finally {
    await watcher.close();
    fs.rmSync(root, { recursive: true, force: true });
  }
}

if (process.argv[2] === "--one") {
  console.log(JSON.stringify(await observe(process.argv[3], process.argv[4] ?? "linked")));
} else {
  const [base = "base/rspack.linux-x64-gnu.node", head = "head/rspack.linux-x64-gnu.node"] = process.argv.slice(2);
  for (const [side, mode] of [
    ["base", "linked"], ["head", "linked"], ["head", "ordinary"],
    ["head", "excluded"], ["base", "excluded"], ["head", "linked"], ["base", "linked"],
  ]) {
    const value = JSON.parse(execFileSync(process.execPath, [
      fileURLToPath(import.meta.url), "--one", side === "base" ? base : head, mode,
    ], { encoding: "utf8", timeout: 60000 }));
    console.log(side, mode, JSON.stringify(value));
    assert.equal(value.fileExists, false);
    assert.equal(value.parentOnly, mode === "ordinary" ? oldSeconds * 1000 : "unlisted");
    const expected = side === "head" && mode !== "ordinary" ? oldSeconds * 1000 : null;
    assert.equal(value.missing, expected);
    assert.equal(value.followingWatch, expected);
  }
}
