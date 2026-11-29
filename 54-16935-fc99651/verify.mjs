import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { performance } from "node:perf_hooks";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";

const count = 32768,
  groups = 128;
const self = fileURLToPath(import.meta.url);
function median(items) {
  const sorted = [...items].sort((a, b) => a - b);
  return (
    (sorted[Math.floor((sorted.length - 1) / 2)] +
      sorted[Math.floor(sorted.length / 2)]) /
    2
  );
}
async function observe(binding, root) {
  const { NativeWatcher } = createRequire(import.meta.url)(
    path.resolve(binding),
  );
  const marker = path.join(root, "ready.js");
  const misses = Array.from({ length: count }, (_, i) =>
    path.join(
      root,
      "group-" + (i % groups),
      "module-" + Math.floor(i / groups) + ".js",
    ),
  );
  const w = new NativeWatcher({ aggregateTimeout: 10 });
  let wakeUp, fail;
  const ready = new Promise((resolve, reject) => {
    wakeUp = resolve;
    fail = reject;
  });
  try {
    w.watch(
      [[], []],
      [[], []],
      [[...misses, marker], []],
      0n,
      (err, result) => {
        if (err) fail(err);
        else if (result.changedFiles.includes(marker)) wakeUp();
      },
      () => {},
    );
    await Promise.race([
      ready,
      delay(30000, undefined, { ref: false }).then(() => {
        throw Error("watcher not ready");
      }),
    ]);
    const check = () => {
      const entries = w.collectTimeInfoEntries().fileTimestamps;
      assert.equal(entries.missing.length, count);
      assert.ok(entries.entries.some((row) => row.path === marker));
    };
    check();
    const samples = [];
    for (let n = 0; n < 25; n++) {
      global.gc();
      const start = performance.now();
      w.collectTimeInfoEntries();
      const elapsed = performance.now() - start;
      if (n >= 5) samples.push(elapsed);
    }
    check();
    return median(samples);
  } finally {
    await w.close();
  }
}
if (process.argv[2] === "--one") {
  console.log(await observe(process.argv[3], process.argv[4]));
} else {
  const [base, head] = process.argv.slice(2);
  assert.ok(base && head, "usage: node verify.mjs BASE.node HEAD.node");
  const root = fs.mkdtempSync(
    path.join(fs.realpathSync(os.tmpdir()), "rspack-missing-snapshot-"),
  );
  try {
    for (let i = 0; i < groups; i++)
      fs.mkdirSync(path.join(root, "group-" + i));
    fs.writeFileSync(path.join(root, "ready.js"), "ready");
    const samples = { base: [], head: [] };
    for (const side of ["base", "head", "head", "base", "head", "base"]) {
      const ms = Number(
        execFileSync(
          process.execPath,
          ["--expose-gc", self, "--one", side === "base" ? base : head, root],
          {
            encoding: "utf8",
            stdio: ["ignore", "pipe", "inherit"],
            timeout: 80000,
          },
        ),
      );
      samples[side].push(ms);
      console.log(side, ms.toFixed(2));
    }
    const ratio = median(samples.head) / median(samples.base);
    console.log(JSON.stringify({ count, groups, samples, ratio }));
    assert.ok(
      ratio > 1.2 && Math.min(...samples.head) > Math.max(...samples.base),
      "This run did not reproduce the snapshot regression",
    );
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
}
