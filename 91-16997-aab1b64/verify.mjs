import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { once } from "node:events";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { performance } from "node:perf_hooks";
import { setTimeout as delay } from "node:timers/promises";

const work = import.meta.dirname;
if (!fs.existsSync(path.join(work, "node_modules/.bin/rspack"))) {
  console.error("Run bash link.sh /absolute/path/to/rspack first.");
  process.exit(1);
}
async function measure(count) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "rspack-watch-scan-"));
  const context = path.join(root, "data", "templates");
  fs.mkdirSync(context, { recursive: true });
  for (let i = 0; i < count; i++) fs.mkdirSync(path.join(context, "dir-" + i));
  fs.mkdirSync(path.join(root, "signals"));
  const input = path.join(root, "signals", "entry.txt");
  fs.writeFileSync(input, "before");
  const asset = path.join(root, "dist", "state.txt");
  await delay(2150);
  const child = spawn("npm", ["run", "build"], {
    cwd: work, env: { ...process.env, BUNDLER_MEMORY_SAMPLE: "0", WATCH_SCAN_ROOT: root },
    detached: true, stdio: ["ignore", "pipe", "pipe"],
  });
  let output = "";
  for (const stream of [child.stdout, child.stderr]) stream.on("data", b => { output = (output + b).slice(-4000); });
  async function waitForAsset(expected) {
    const limit = performance.now() + 90000;
    while (!fs.existsSync(asset) || fs.readFileSync(asset, "utf8") !== expected) {
      assert.ok(performance.now() < limit && child.exitCode === null, "missing asset " + expected + "\n" + output);
      await delay(5);
    }
  }
  try {
    await waitForAsset("before");
    const start = performance.now();
    fs.writeFileSync(input, "after");
    await waitForAsset("after");
    const firstEditMs = Math.round(performance.now() - start);
    const laterEditMs = [];
    for (let i = 0; i < 5; i++) {
      await delay(200);
      const value = "later-" + i;
      const started = performance.now();
      fs.writeFileSync(input, value);
      await waitForAsset(value);
      laterEditMs.push(Math.round(performance.now() - started));
    }
    return { firstEditMs, laterEditMs };
  } finally {
    const closed = child.exitCode === null && child.signalCode === null ? once(child, "close") : Promise.resolve();
    try { process.kill(-child.pid, "SIGTERM"); } catch (err) { if (err.code !== "ESRCH") throw err; }
    await closed;
    fs.rmSync(root, { recursive: true, force: true });
  }
}

if (process.argv[2] === "--trial") {
  const load = createRequire(import.meta.url);
  const cli = fs.realpathSync(path.join(work, "node_modules/.bin/rspack"));
  const loader = path.resolve(path.dirname(cli), "../../../crates/node_binding/binding.js");
  const target = fs.realpathSync(process.env.NAPI_RS_NATIVE_LIBRARY_PATH);
  assert.strictEqual(load(loader).NativeWatcher, load(target).NativeWatcher);
  console.log(JSON.stringify(await measure(Number(process.argv[3]))));
} else {
  const [base = "../base/rspack.linux-x64-gnu.node", head = "../head/rspack.linux-x64-gnu.node"] = process.argv.slice(2);
  const script = fileURLToPath(import.meta.url);
  const counts = (process.env.SCAN_COUNTS ?? "4096,16384").split(",").map(Number);
  const comparisons = [];
  for (const count of counts) {
    const rows = { base: [], head: [] };
    for (const [side, binary] of [["base", base], ["head", head], ["head", head], ["base", base]]) {
      const env = { ...process.env, NAPI_RS_NATIVE_LIBRARY_PATH: fs.realpathSync(binary) };
      const raw = execFileSync(process.execPath, [script, "--trial", String(count)], {
        env, encoding: "utf8", timeout: 120000,
      });
      rows[side].push(JSON.parse(raw));
    }
    const totalFirst = list => list.reduce((sum, row) => sum + row.firstEditMs, 0);
    const firstRatio = totalFirst(rows.head) / totalFirst(rows.base);
    comparisons.push({ count, ...rows, firstRatio });
    console.log(JSON.stringify(comparisons.at(-1)));
  }
  const largest = comparisons.reduce((a, b) => a.count > b.count ? a : b);
  assert.ok(largest.firstRatio > 1.5, "the initial-watch latency regression did not reproduce");
}
