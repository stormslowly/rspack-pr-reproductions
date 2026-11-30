import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { performance } from "node:perf_hooks";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";

function watchDescriptorFile() {
  for (const fd of fs.readdirSync("/proc/self/fd")) {
    try {
      if (fs.readlinkSync("/proc/self/fd/" + fd).includes("inotify")) return "/proc/self/fdinfo/" + fd;
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
    }
  }
  throw new Error("No inotify descriptor found");
}

function readWatches(fdinfo, templateInodes) {
  const watches = new Map();
  for (const match of fs.readFileSync(fdinfo, "utf8").matchAll(/^inotify wd:([0-9a-f]+) ino:([0-9a-f]+)/gm)) {
    if (templateInodes.has(match[2])) watches.set(match[2], match[1]);
  }
  return watches;
}

async function observe(binding) {
  const { NativeWatcher } = createRequire(import.meta.url)(fs.realpathSync(binding));
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "retained-templates-"));
  const context = path.join(root, "templates");
  const signals = path.join(root, "signals");
  fs.mkdirSync(context);
  fs.mkdirSync(signals);
  const inputs = new Map();
  const old = 1600000000.125;
  for (let i = 0; i < 1024; i++) {
    const dir = path.join(context, "group-" + i);
    const file = path.join(dir, "page.html");
    fs.mkdirSync(dir);
    fs.writeFileSync(file, "original");
    fs.utimesSync(file, old, old);
    fs.utimesSync(dir, old, old);
    inputs.set(fs.statSync(dir, { bigint: true }).ino.toString(16), file);
  }
  fs.utimesSync(context, old, old);
  await delay(2150);
  const start = Date.now();
  const markers = Array.from({ length: 5 }, (_, i) => path.join(signals, "entry-" + i + ".js"));
  for (const marker of markers) fs.writeFileSync(marker, "registration marker");
  const barrier = path.join(signals, "barrier.js");
  fs.writeFileSync(barrier, "old");
  fs.utimesSync(barrier, old, old);
  const missing = path.join(context, "generated", "pending", "entry.js");

  const watcher = new NativeWatcher({ aggregateTimeout: 5, followSymlinks: false });
  const changed = new Set();
  let failure;
  function update(i) {
    const files = i === 0 ? [[markers[0], barrier], []] : [[markers[i]], [markers[i - 1]]];
    watcher.watch(files, [i === 0 ? [context] : [], []], [i === 0 ? [missing] : [], []], BigInt(start), (err, batch) => {
      if (err) failure = err;
      else for (const file of batch.changedFiles) changed.add(file);
    }, () => {});
  }
  async function waitFor(file) {
    const end = Date.now() + 10000;
    while (!changed.has(file)) {
      if (failure) throw failure;
      assert.ok(Date.now() < end, "No aggregate for " + file);
      await delay(2);
    }
  }
  try {
    update(0);
    await waitFor(markers[0]);
    const fdinfo = watchDescriptorFile();
    let previous = readWatches(fdinfo, inputs);
    assert.equal(previous.size, inputs.size, "Both revisions must cover every directory at startup");
    const updates = [];
    for (let i = 1; i <= 3; i++) {
      const began = performance.now();
      update(i);
      await waitFor(markers[i]);
      const ms = +(performance.now() - began).toFixed(1);
      const current = readWatches(fdinfo, inputs);
      assert.equal(current.size, inputs.size);
      const replaced = [...previous].filter(([inode, wd]) => current.get(inode) !== wd).length;
      updates.push({ ms, replaced });
      previous = current;
    }

    changed.clear();
    update(4);
    const deadline = performance.now() + 100;
    let sample;
    // The kernel table fixes the timing of a real file write. It is read-only.
    while (performance.now() < deadline && !sample) {
      const current = readWatches(fdinfo, inputs);
      sample = [...inputs].find(([inode]) => !current.has(inode));
    }
    const absentBeforeWrite = Boolean(sample);
    const [inode, edited] = sample ?? inputs.entries().next().value;
    fs.writeFileSync(edited, "edited during rewatch");
    const absentAfterWrite = !readWatches(fdinfo, inputs).has(inode);
    await waitFor(markers[4]);
    await delay(100);
    fs.writeFileSync(barrier, "unrelated edit");
    await waitFor(barrier);
    const firstEditReported = changed.has(context);
    const timestamp = () => watcher.collectTimeInfoEntries().fileTimestamps.entries.find(row => row.path === edited)?.timestamp;
    const staleTimestamp = timestamp() === old * 1000;
    assert.equal(fs.readFileSync(edited, "utf8"), "edited during rewatch");
    changed.clear();
    fs.writeFileSync(edited, "edited once watches are installed");
    await waitFor(context);
    const nextEditReported = Math.abs(timestamp() - fs.statSync(edited).mtimeMs) < 2;
    return { updates, absentBeforeWrite, absentAfterWrite, firstEditReported, staleTimestamp, nextEditReported };
  } finally {
    await watcher.close();
    fs.rmSync(root, { recursive: true, force: true });
  }
}

if (process.argv[2] === "--one") {
  console.log(JSON.stringify(await observe(process.argv[3])));
} else {
  const [base = "base/rspack.linux-x64-gnu.node", head = "head/rspack.linux-x64-gnu.node"] = process.argv.slice(2);
  for (const side of ["base", "head", "head", "base"]) {
    const row = JSON.parse(execFileSync(process.execPath, [
      fileURLToPath(import.meta.url), "--one", side === "head" ? head : base,
    ], { encoding: "utf8", timeout: 45000 }));
    console.log(side, JSON.stringify(row));
    const lost = side === "head";
    assert.ok(row.updates.every(update => update.replaced === (lost ? 1024 : 0)));
    assert.equal(row.absentBeforeWrite, lost);
    assert.equal(row.absentAfterWrite, lost);
    assert.equal(row.firstEditReported, !lost);
    assert.equal(row.staleTimestamp, lost);
    assert.equal(row.nextEditReported, true);
  }
}
