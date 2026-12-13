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
const generated = path.join(project, "generated");
const target = path.join(generated, "entry.js");
const signal = path.join(project, "signal.js");
fs.mkdirSync(project);
fs.writeFileSync(signal, "old");
fs.utimesSync(signal, 1, 1);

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
  watcher.watch([[signal], []], [[], []], [[target], []], BigInt(Date.now()),
    (err, result) => {
      if (err) throw err;
      for (const file of result.changedFiles) changed.add(file);
    }, () => {});
  assert.ok(await until(() => watched(project)), "project watch established");
  await delay(200);
  fs.mkdirSync(generated);
  assert.ok(await until(() => watched(generated)), "intermediate directory initially watched");
  const inode = fs.statSync(generated, { bigint: true }).ino;
  const parked = path.join(root, "parked");
  fs.renameSync(generated, parked);
  assert.ok(await until(() => !watched(parked)), "inotify watch removed after moving out");
  fs.renameSync(parked, generated);
  assert.equal(fs.statSync(generated, { bigint: true }).ino, inode);
  const directoryWatched = await until(() => watched(generated), 1000);
  fs.writeFileSync(target, "export default 1");
  const delivered = await until(() => changed.has(target));
  fs.writeFileSync(signal, "new");
  assert.ok(await until(() => changed.has(signal)), "independent change delivered");
  console.log(JSON.stringify({ directoryWatched, delivered, signal: true }));
} finally {
  await watcher.close();
  fs.rmSync(root, { recursive: true, force: true });
}
