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
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), "missing-generated-"));
  const project = path.join(temp, "project");
  const signals = path.join(temp, "signals");
  fs.mkdirSync(project);
  fs.mkdirSync(signals);
  const generated = path.join(project, "generated");
  const deep = path.join(generated, "modules");
  const missing = path.join(deep, "entry.js");
  const ready = path.join(signals, "ready.js");
  const barrier = path.join(signals, "barrier.js");
  fs.writeFileSync(ready, "ready");
  fs.writeFileSync(barrier, "old");
  fs.utimesSync(barrier, 1600000000, 1600000000);

  const watcher = new NativeWatcher({ aggregateTimeout: 5 });
  const changed = new Set();
  try {
    watcher.watch([[ready, barrier], []], [[], []], [[missing], []], BigInt(Date.now() - 2000),
      (error, batch) => {
        if (error) throw error;
        for (const file of batch.changedFiles) changed.add(file);
      }, () => {});
    await waitFor(() => changed.has(ready), "initial watch callback");
    assert.ok(isWatched(project), "the missing dependency must start at its existing ancestor");
    fs.mkdirSync(deep, { recursive: true });
    await waitFor(() => isWatched(deep), "coverage of generated/modules");
    // Allow the directory-creation event and its descendant scan to finish before moving anything.
    fs.appendFileSync(barrier, "first barrier");
    await waitFor(() => changed.has(barrier), "first barrier");
    changed.clear();
    const projectStillWatched = isWatched(project);
    fs.renameSync(generated, path.join(temp, "previous-generation"));
    fs.mkdirSync(deep, { recursive: true });
    fs.writeFileSync(missing, "export default 42;\n");
    await delay(150);
    fs.appendFileSync(barrier, "second barrier");
    await waitFor(() => changed.has(barrier), "independent edit after the replacement");
    return {
      projectStillWatched,
      replacementWatched: isWatched(deep),
      dependencyReported: changed.has(missing),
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
    assert.equal(result.projectStillWatched, side === "base");
    assert.equal(result.replacementWatched, side === "base");
    assert.equal(result.dependencyReported, side === "base");
    assert.equal(result.independentEditReported, true);
  }
}
