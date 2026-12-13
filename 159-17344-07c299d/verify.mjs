import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";

assert.equal(process.platform, "linux");
const load = createRequire(import.meta.url);
if (process.argv[2] !== "--trial") {
  const binding = "rspack.linux-x64-gnu.node";
  const [base, head] = process.argv.slice(2);
  for (const [side, modulePath] of [
    ["Watchpack", "watchpack"],
    ["base", base ?? path.join(import.meta.dirname, "..", "base", binding)],
    ["head", head ?? path.join(import.meta.dirname, "..", "head", binding)],
  ]) {
    const output = execFileSync(process.execPath, [
      fileURLToPath(import.meta.url), "--trial",
      modulePath === "watchpack" ? modulePath : fs.realpathSync(modulePath),
    ], { encoding: "utf8", timeout: 20000 });
    const result = JSON.parse(output);
    console.log(side, result);
    assert.deepEqual(result, {
      directoryWatched: side !== "head",
      targetDelivered: side !== "head",
      controlDelivered: true,
    });
  }
  process.exit(0);
}

const root = fs.mkdtempSync(path.join(os.tmpdir(), "rspack-symlink-restore-"));
const project = path.join(root, "project");
const dist = path.join(root, "package", "dist");
const link = path.join(project, "linked-package");
const parked = path.join(root, "parked-link");
const target = path.join(link, "dist", "entry.js");
const signal = path.join(project, "signal.js");
fs.mkdirSync(project);
fs.mkdirSync(dist, { recursive: true });
fs.symlinkSync(path.dirname(dist), link, "dir");
fs.writeFileSync(signal, "before");
fs.utimesSync(signal, 1, 1);

function watched(directory) {
  const inode = fs.statSync(directory, { bigint: true }).ino.toString(16);
  return fs.readdirSync("/proc/self/fdinfo").some(fd => {
    try {
      const info = fs.readFileSync(path.join("/proc/self/fdinfo", fd), "utf8");
      return info.split("\n").some(line =>
        line.startsWith("inotify wd:") && line.split(/\s+/).includes("ino:" + inode));
    } catch (error) {
      if (error.code === "ENOENT") return false;
      throw error;
    }
  });
}
async function until(condition, timeout = 3000) {
  const deadline = Date.now() + timeout;
  while (!condition() && Date.now() < deadline) await delay(20);
  return condition();
}

const changed = new Set();
function record(files) {
  for (const file of files) changed.add(file);
}

function subscribe(modulePath) {
  const aggregateTimeout = 20;
  if (modulePath === "watchpack") {
    assert.equal(load("watchpack/package.json").version, "2.6.4");
    const Watchpack = load("watchpack");
    const watcher = new Watchpack({ aggregateTimeout, poll: false });
    watcher.on("aggregated", record);
    watcher.watch({ files: [signal], directories: [], missing: [target], startTime: Date.now() });
    return watcher;
  }
  const { NativeWatcher } = load(modulePath);
  const watcher = new NativeWatcher({ aggregateTimeout });
  watcher.watch([[signal], []], [[], []], [[target], []], BigInt(Date.now()), (err, result) => {
    if (err) throw err;
    record(result.changedFiles);
  }, () => {});
  return watcher;
}

const watcher = subscribe(process.argv[3]);
try {
  assert.ok(await until(() => watched(project) && watched(dist)), "initial watches");
  await delay(200);
  const linkInode = fs.lstatSync(link, { bigint: true }).ino;
  fs.renameSync(link, parked);
  fs.writeFileSync(signal, "while parked");
  assert.ok(await until(() => changed.has(signal)), "watcher processed events while link was away");
  fs.renameSync(parked, link);
  assert.equal(fs.lstatSync(link, { bigint: true }).ino, linkInode);
  await delay(200);
  const directoryWatched = await until(() => watched(dist), 1000);
  assert.equal(changed.has(target), false, "target absent before creation");
  fs.writeFileSync(target, "export default 1");
  const targetDelivered = await until(() => changed.has(target));
  changed.delete(signal);
  fs.writeFileSync(signal, "after");
  const controlDelivered = await until(() => changed.has(signal));
  console.log(JSON.stringify({ directoryWatched, targetDelivered, controlDelivered }));
} finally {
  await watcher.close();
  fs.rmSync(root, { recursive: true, force: true });
}
