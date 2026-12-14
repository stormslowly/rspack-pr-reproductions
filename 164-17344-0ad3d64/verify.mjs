import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";

const binaryName = "rspack.linux-x64-gnu.node";
if (process.argv[2] !== "--trial") {
  assert.equal(process.platform, "linux");
  const [base, head] = process.argv.slice(2);
  for (const [side, binary] of [
    ["base", base ?? path.join(import.meta.dirname, "..", "base", binaryName)],
    ["head", head ?? path.join(import.meta.dirname, "..", "head", binaryName)],
  ]) {
    const result = JSON.parse(execFileSync(process.execPath, [
      fileURLToPath(import.meta.url), "--trial", fs.realpathSync(binary),
    ], { encoding: "utf8", timeout: 20000 }));
    console.log(side, result);
    assert.deepEqual(result, {
      directoryWatched: side === "base",
      delivered: side === "base",
      signal: true,
    });
  }
  process.exit(0);
}

const { NativeWatcher } = createRequire(import.meta.url)(process.argv[3]);
const root = fs.mkdtempSync(path.join(os.tmpdir(), "rspack-missing-"));
const project = path.join(root, "project");
const link = path.join(project, "linked-package");
const external = path.join(root, "external-package");
const dist = path.join(external, "dist");
const target = path.join(link, "dist", "entry.js");
const control = path.join(root, "control");
const signal = path.join(control, "signal.js");
const added = path.join(control, "added.js");
fs.mkdirSync(project);
fs.mkdirSync(control);
fs.writeFileSync(signal, "old");
fs.writeFileSync(added, "old");
fs.utimesSync(signal, 1, 1);
fs.utimesSync(added, 1, 1);

function watched(directory) {
  const inode = fs.statSync(directory, { bigint: true }).ino.toString(16);
  return fs.readdirSync("/proc/self/fdinfo").some(fd => {
    try {
      return fs.readFileSync(path.join("/proc/self/fdinfo", fd), "utf8")
        .split("\n").some(line => line.startsWith("inotify wd:") && line.split(/\s+/).includes("ino:" + inode));
    } catch (err) {
      if (err.code === "ENOENT") return false;
      throw err;
    }
  });
}

async function until(condition, timeout = 3000) {
  const deadline = Date.now() + timeout;
  while (!condition() && Date.now() < deadline) await delay(20);
  return condition();
}

const changed = new Set();
const watcher = new NativeWatcher({ aggregateTimeout: 20 });
try {
  function collect(err, result) {
    if (err) throw err;
    for (const file of result.changedFiles) changed.add(file);
  }
  watcher.watch([[signal], []], [[], []], [[target], []], BigInt(Date.now()), collect, () => {});
  assert.ok(await until(() => watched(project) && watched(control)), "initial watches");
  fs.writeFileSync(signal, "ready");
  assert.ok(await until(() => changed.has(signal)), "initial callback ready");
  changed.clear();
  fs.symlinkSync(external, link);
  assert.ok(fs.lstatSync(link).isSymbolicLink() && !fs.existsSync(link));
  fs.writeFileSync(signal, "after link");
  assert.ok(await until(() => changed.has(signal)), "link creation processed before target exists");
  fs.mkdirSync(dist, { recursive: true });
  assert.equal(fs.realpathSync(path.dirname(target)), dist);
  watcher.watch([[added], []], [[], []], [[], []], BigInt(1), collect, () => {});
  assert.ok(await until(() => changed.has(added)), "second watch applied");
  const directoryWatched = await until(() => watched(dist), 1000);
  fs.writeFileSync(path.join(dist, "entry.js"), "export default 1");
  const delivered = await until(() => changed.has(target));
  changed.delete(signal);
  fs.writeFileSync(signal, "new");
  assert.ok(await until(() => changed.has(signal)), "independent change delivered");
  console.log(JSON.stringify({ directoryWatched, delivered, signal: true }));
} finally {
  await watcher.close();
  fs.rmSync(root, { recursive: true, force: true });
}
