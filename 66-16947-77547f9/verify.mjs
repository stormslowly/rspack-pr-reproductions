import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { performance } from "node:perf_hooks";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const samples = 9;
const warmups = 2;
function median(values) {
  const sorted = values.slice().sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
}

async function observe(binding, count) {
  const { NativeWatcher } = require(fs.realpathSync(binding));
  const root = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), "optional-candidates-"));
  const markerDir = path.join(root, "src");
  fs.mkdirSync(markerDir);
  const ready = path.join(markerDir, "ready.js");
  fs.writeFileSync(ready, "ready");
  const markers = Array.from({ length: 2 * (samples + warmups) }, (_, i) => path.join(markerDir, i + ".js"));
  const directories = [];
  let parent = root;
  for (const segment of ["workspace", "packages", "app", "generated"]) {
    parent = path.join(parent, segment);
    fs.mkdirSync(parent);
    directories.push(parent);
  }
  const files = [...markers, ...directories.map(dir => path.join(dir, "package.json"))];
  const old = 1600000000;
  for (const file of files) {
    fs.writeFileSync(file, "{}");
    fs.utimesSync(file, old, old);
  }
  const missing = Array.from({ length: count }, (_, i) => path.join(parent, "pkg-" + i, "optional.js"));

  const watcher = new NativeWatcher({ aggregateTimeout: 1, followSymlinks: false });
  let callback;
  function onChange(filename, run) {
    let timer;
    return new Promise((resolve, reject) => {
      timer = setTimeout(() => reject(new Error("No watch callback for " + filename)), 15000);
      callback = (err, batch) => {
        if (err) reject(err);
        else if (batch.changedFiles.includes(filename)) resolve(performance.now());
      };
      run();
    }).finally(() => clearTimeout(timer));
  }
  try {
    const now = new Date();
    fs.utimesSync(ready, now, now);
    await onChange(ready, () => watcher.watch(
      [[...files, ready], []], [[], []], [missing, []], BigInt(Date.now() - 4000),
      (err, batch) => callback(err, batch), () => {},
    ));
    const snapshot = watcher.collectTimeInfoEntries();
    assert.equal(snapshot.fileTimestamps.missing.length, count);
    assert.equal(snapshot.directoryTimestamps.entries.length, 0);
    assert.equal(snapshot.directoryTimestamps.missing.length, 0);
    const times = { editOnly: [], metadataThenEdit: [] };
    for (let round = 0; round < samples + warmups; round++) {
      for (const offset of [0, 1]) {
        const withMetadata = (offset + round) % 2 === 1;
        const marker = markers[2 * round + offset];
        await delay(15);
        let started;
        const delivered = await onChange(marker, () => {
          started = performance.now();
          if (withMetadata) {
            for (const dir of directories) fs.utimesSync(dir, old + round + 1, old + round + 1);
          }
          fs.writeFileSync(marker, "export default " + round);
        });
        if (round >= warmups) times[withMetadata ? "metadataThenEdit" : "editOnly"].push(delivered - started);
      }
    }
    return Object.fromEntries(Object.entries(times).map(([name, rows]) => [name, +median(rows).toFixed(2)]));
  } finally {
    await watcher.close();
    fs.rmSync(root, { recursive: true, force: true });
  }
}

if (process.argv[2] === "--one") {
  console.log(JSON.stringify(await observe(process.argv[3], Number(process.argv[4]))));
} else {
  const [base = "base/rspack.linux-x64-gnu.node", head = "head/rspack.linux-x64-gnu.node"] = process.argv.slice(2);
  for (const count of [256, 8192]) {
    const reports = { base: [], head: [] };
    for (const side of ["base", "head", "head", "base", "base", "head"]) {
      const result = JSON.parse(execFileSync(process.execPath, [
        fileURLToPath(import.meta.url), "--one", side === "base" ? base : head, String(count),
      ], { encoding: "utf8", timeout: 60000 }));
      reports[side].push(result);
    }
    console.log(JSON.stringify({ count, reports }));
    if (count === 8192) {
      const typical = side => median(reports[side].map(row => row.metadataThenEdit));
      assert.ok(typical("head") > 2 * typical("base"), "The directory-event slowdown was not reproduced");
    }
  }
}
