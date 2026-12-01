import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { once } from "node:events";
import { execFileSync, spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";

const fixture = import.meta.dirname;
if (!fs.existsSync(path.join(fixture, "node_modules/.bin/rspack"))) {
  console.error("Run bash link.sh /absolute/path/to/rspack first.");
  process.exit(1);
}
if (process.argv[2] !== "--isolated") {
  const [base = "../base/rspack.linux-x64-gnu.node", head = "../head/rspack.linux-x64-gnu.node"] = process.argv.slice(2);
  const script = fileURLToPath(import.meta.url);
  for (const [side, binary] of [["base", base], ["head", head], ["head", head], ["base", base]]) {
    const env = { ...process.env, NAPI_RS_NATIVE_LIBRARY_PATH: fs.realpathSync(binary) };
    const namespace = fs.readlinkSync("/proc/self/ns/user");
    const args = ["-Urmpf", "--mount-proc", process.execPath, script, "--isolated", namespace];
    const raw = execFileSync("unshare", args, { env, encoding: "utf8", timeout: 45000 });
    const row = JSON.parse(raw);
    console.log(side, JSON.stringify(row));
    assert.equal(row.quota, 12);
    assert.equal(row.limitError, side === "head");
    assert.equal(row.afterEdit, side === "head" ? "new 1 v1" : "new 1 v2");
    assert.equal(row.fresh, "new fresh v3");
    assert.ok(row.freshWatchCount <= row.quota);
    assert.equal(row.initialChildWatches, side === "head" ? 8 : 0);
  }
  process.exit(0);
}
const load = createRequire(import.meta.url);
const installedCli = fs.realpathSync(path.join(fixture, "node_modules/.bin/rspack"));
const loader = path.resolve(path.dirname(installedCli), "../../../crates/node_binding/binding.js");
const selected = fs.realpathSync(process.env.NAPI_RS_NATIVE_LIBRARY_PATH);
assert.strictEqual(load(loader).NativeWatcher, load(selected).NativeWatcher, "CLI must select the requested CI binding");
assert.notEqual(fs.readlinkSync("/proc/self/ns/user"), process.argv[3], "expected a private user namespace");
const root = fs.mkdtempSync(path.join(os.tmpdir(), "rspack-context-quota-"));
const at = (...parts) => path.join(root, ...parts);
const old = at("data", "old");
const children = Array.from({ length: 8 }, (_, i) => path.join(old, "child" + i));
for (const dir of [...children, at("signals"), ...["a", "b", "c"].map(n => at("data", n))]) {
  fs.mkdirSync(dir, { recursive: true });
}
const stage = at("signals", "stage");
const pulse = at("signals", "pulse");
const input = at("data", "a", "value.txt");
fs.writeFileSync(stage, "old");
fs.writeFileSync(pulse, "0");
fs.writeFileSync(input, "v1");
const capFile = "/proc/sys/user/max_inotify_watches";
let build;
let log;
function start() {
  log = "";
  build = spawn("npm", ["run", "build"], {
    cwd: fixture, env: { ...process.env, WATCH_CASE_ROOT: root },
    detached: true, stdio: ["ignore", "pipe", "pipe"],
  });
  build.stdout.on("data", data => { log = (log + data).slice(-10000); });
  build.stderr.on("data", data => { log = (log + data).slice(-10000); });
}
async function stop() {
  if (!build) return;
  const closed = build.exitCode === null && build.signalCode === null ? once(build, "close") : Promise.resolve();
  try { process.kill(-build.pid, "SIGTERM"); } catch (e) { if (e.code !== "ESRCH") throw e; }
  await closed;
}
function state() {
  return fs.existsSync(at("dist", "state.txt")) ? fs.readFileSync(at("dist", "state.txt"), "utf8") : "";
}
async function waitFor(test, label, timeout = 15000) {
  const end = Date.now() + timeout;
  while (!test()) {
    assert.ok(Date.now() < end, label + "\n" + log);
    await delay(20);
  }
}
function watches() {
  if (!fs.existsSync(at("pid"))) return [];
  const dir = "/proc/" + fs.readFileSync(at("pid"), "utf8") + "/fdinfo";
  if (!fs.existsSync(dir)) return [];
  const inodes = [];
  for (const fd of fs.readdirSync(dir)) {
    try {
      const info = fs.readFileSync(path.join(dir, fd), "utf8");
      for (const m of info.matchAll(/^inotify wd:\w+ ino:(\w+)/gm)) inodes.push(m[1]);
    } catch (e) {
      if (e.code !== "ENOENT" && e.code !== "ESRCH") throw e;
    }
  }
  return inodes;
}
const inode = dir => fs.statSync(dir, { bigint: true }).ino.toString(16);
const coveredNew = () => ["a", "b", "c"].every(n => watches().includes(inode(at("data", n))));
try {
  start();
  await waitFor(() => state() === "old 0 v1" && watches().includes(inode(old)), "initial watch");
  fs.writeFileSync(pulse, "1");
  await waitFor(() => state() === "old 1 v1", "positive control before switching contexts");
  await delay(300);
  const initial = watches();
  const quota = 12;
  assert.ok(initial.length <= quota, "initial watch set must fit the fixture quota");
  const initialChildWatches = children.filter(dir => initial.includes(inode(dir))).length;
  fs.writeFileSync(capFile, String(quota));
  fs.writeFileSync(stage, "new");
  await waitFor(() => state() === "new 1 v1", "build switches to the new contexts");
  await waitFor(() => coveredNew() || /OS file watch limit reached/i.test(log), "watch registration outcome");
  const limitError = /OS file watch limit reached/i.test(log);
  fs.writeFileSync(input, "v2");
  const deadline = Date.now() + 2000;
  while (state() !== "new 1 v2" && Date.now() < deadline) await delay(20);
  const afterEdit = state();
  await stop();
  fs.writeFileSync(pulse, "fresh");
  start();
  await waitFor(() => state() === "new fresh v2" && coveredNew(), "fresh watch fits the same quota");
  const freshWatchCount = watches().length;
  assert.ok(freshWatchCount <= quota, "the requested final set must fit");
  fs.writeFileSync(input, "v3");
  await waitFor(() => state() === "new fresh v3", "live edit after fresh registration");
  console.log(JSON.stringify({ initialWatches: initial.length, initialChildWatches, quota, limitError, afterEdit, freshWatchCount, fresh: state() }));
} finally {
  await stop();
  fs.rmSync(root, { recursive: true, force: true });
}
