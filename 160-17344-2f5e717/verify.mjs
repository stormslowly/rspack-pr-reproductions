import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";

function watched(dir) {
  const inode = fs.statSync(dir, { bigint: true }).ino.toString(16);
  return fs.readdirSync("/proc/self/fdinfo").some(fd => {
    try {
      return fs.readFileSync(path.join("/proc/self/fdinfo", fd), "utf8")
        .split("\n").some(line => line.startsWith("inotify wd:") &&
          line.split(/\s+/).includes("ino:" + inode));
    } catch (err) {
      if (err.code === "ENOENT") return false;
      throw err;
    }
  });
}

async function until(predicate, timeout = 3000) {
  const deadline = Date.now() + timeout;
  while (!predicate() && Date.now() < deadline) await delay(15);
  return predicate();
}

async function trial(binding) {
  const { NativeWatcher } = createRequire(import.meta.url)(binding);
  const project = process.env.CASE_PROJECT;
  const intermediate = process.env.CASE_INTERMEDIATE;
  const leaf = path.join(intermediate, "nested");
  const target = path.join(leaf, "entry.js");
  const signal = path.join(path.dirname(project), "control", "signal.js");
  fs.mkdirSync(project);
  fs.mkdirSync(path.dirname(signal));
  fs.writeFileSync(signal, "old");
  fs.utimesSync(signal, 1, 1);
  const changed = new Set();
  const watcher = new NativeWatcher({ aggregateTimeout: 20 });
  try {
    watcher.watch([[signal], []], [[], []], [[target], []], BigInt(Date.now()),
      (err, result) => {
        if (err) throw err;
        for (const file of result.changedFiles) changed.add(file);
      }, () => {});
    assert.ok(await until(() => fs.existsSync(intermediate) && watched(project) &&
      watched(path.dirname(signal))), "first watch installed");
    fs.writeFileSync(signal, "ready");
    assert.ok(await until(() => changed.has(signal)), "independent callback ready");
    const intermediateWatched = watched(intermediate);
    fs.mkdirSync(leaf);
    fs.writeFileSync(target, "export default 1");
    const targetDelivered = await until(() => changed.has(target));
    changed.delete(signal);
    fs.writeFileSync(signal, "control");
    const controlDelivered = await until(() => changed.has(signal));
    return { intermediateWatched, targetDelivered, controlDelivered };
  } finally {
    await watcher.close();
  }
}

assert.equal(process.platform, "linux");
if (process.argv[2] === "--trial") {
  console.log(JSON.stringify(await trial(process.argv[3])));
} else {
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "rspack-register-"));
  try {
    const library = path.join(scratch, "create-intermediate.so");
    execFileSync("cc", ["-shared", "-fPIC", "-o", library,
      path.join(import.meta.dirname, "create-intermediate.c"), "-ldl"]);
    for (const [i, side] of ["base", "head"].entries()) {
      const root = path.join(scratch, side);
      fs.mkdirSync(root);
      const project = path.join(root, "project");
      const binary = process.argv[2 + i] ??
        path.join(import.meta.dirname, "..", side, "rspack.linux-x64-gnu.node");
      const result = JSON.parse(execFileSync(process.execPath, [
        fileURLToPath(import.meta.url), "--trial", path.resolve(binary),
      ], { encoding: "utf8", timeout: 20000, env: { ...process.env,
        LD_PRELOAD: library, CASE_PROJECT: project,
        CASE_INTERMEDIATE: path.join(project, "generated") } }));
      console.log(side, result);
      assert.deepEqual(result, { intermediateWatched: side === "base",
        targetDelivered: side === "base", controlDelivered: true });
    }
  } finally {
    fs.rmSync(scratch, { recursive: true, force: true });
  }
}
