import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { execFileSync, spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { once } from "node:events";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";

const fixture = import.meta.dirname;
if (!fs.existsSync(path.join(fixture, "node_modules/.bin/rspack"))) {
  console.error("Run bash link.sh /absolute/path/to/rspack first.");
  process.exit(1);
}
if (process.argv[2] !== "--trial") {
  const [base = "../base/rspack.linux-x64-gnu.node", head = "../head/rspack.linux-x64-gnu.node"] = process.argv.slice(2);
  const script = fileURLToPath(import.meta.url);
  for (const [side, binary] of [["base", base], ["head", head], ["head", head], ["base", base]]) {
    const env = { ...process.env, NAPI_RS_NATIVE_LIBRARY_PATH: fs.realpathSync(binary) };
    const raw = execFileSync(process.execPath, [script, "--trial"], { env, encoding: "utf8", timeout: 45000 });
    const row = JSON.parse(raw);
    console.log(side, JSON.stringify(row));
    assert.equal(row.watchedAfterRotation, side === "base");
    assert.equal(row.afterSourceEdit, side === "base" ? "2 c present v2" : "2 c present v1");
    assert.equal(row.afterIndependentEdit, "2 d present v2");
  }
  process.exit(0);
}
const load = createRequire(import.meta.url);
const installedCli = fs.realpathSync(path.join(fixture, "node_modules/.bin/rspack"));
const loader = path.resolve(path.dirname(installedCli), "../../../crates/node_binding/binding.js");
const selected = fs.realpathSync(process.env.NAPI_RS_NATIVE_LIBRARY_PATH);
assert.strictEqual(load(loader).NativeWatcher, load(selected).NativeWatcher, "CLI must select the requested CI binding");

const root = fs.mkdtempSync(path.join(os.tmpdir(), "rspack-roundtrip-"));
const at = (...parts) => path.join(root, ...parts);
const directory = at("workspace", "generated");
const real = path.join(directory, "entry.txt");
const stage = at("signals", "stage");
const pulse = at("signals", "pulse");
for (const name of ["workspace", "signals"]) fs.mkdirSync(at(name));
fs.mkdirSync(directory);
fs.writeFileSync(real, "v1");
fs.writeFileSync(stage, "1");
fs.writeFileSync(pulse, "a");
const build = spawn("npm", ["run", "build"], {
  cwd: fixture, env: { ...process.env, WATCH_CASE_ROOT: root },
  detached: true, stdio: ["ignore", "pipe", "pipe"],
});
let log = "";
build.stdout.on("data", data => { log = (log + data).slice(-8000); });
build.stderr.on("data", data => { log = (log + data).slice(-8000); });

function readState() {
  return fs.existsSync(at("dist", "state.txt")) ? fs.readFileSync(at("dist", "state.txt"), "utf8") : "";
}
async function waitFor(test, description, timeout = 15000) {
  const end = Date.now() + timeout;
  while (!test()) {
    assert.ok(build.exitCode === null && Date.now() < end, description + "\n" + log);
    await delay(20);
  }
}
function watched(directory) {
  const pid = fs.readFileSync(at("pid"), "utf8");
  const inode = fs.statSync(directory, { bigint: true }).ino.toString(16);
  const fdinfo = "/proc/" + pid + "/fdinfo";
  for (const fd of fs.readdirSync(fdinfo)) {
    try {
      if (fs.readFileSync(path.join(fdinfo, fd), "utf8").split("\n")
        .some(line => line.startsWith("inotify ") && line.includes(" ino:" + inode + " "))) return true;
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
    }
  }
  return false;
}

try {
  await waitFor(() => readState() === "1 a present v1" && fs.existsSync(at("scanned")), "initial context scan");
  fs.writeFileSync(stage, "2");
  await waitFor(() => readState() === "2 a present v1" && watched(directory), "real source registered");
  fs.writeFileSync(pulse, "b");
  await waitFor(() => readState() === "2 b present v1", "second registration applied");
  const sourceInode = fs.statSync(directory, { bigint: true }).ino;
  fs.writeFileSync(at("armed"), "");
  fs.renameSync(directory, at("staged"));
  await waitFor(() => fs.existsSync(at("classifying")), "the move reached the event filter");
  fs.renameSync(at("staged"), directory);
  fs.writeFileSync(at("restored"), "");
  assert.equal(fs.statSync(directory, { bigint: true }).ino, sourceInode);
  await delay(150);
  fs.writeFileSync(pulse, "c");
  await waitFor(() => readState() === "2 c present v1", "successful registration following the rotation");
  const expected = "2 c present v2";
  await delay(200);
  const watchedAfterRotation = watched(directory);
  fs.writeFileSync(real, "v2");
  const deadline = Date.now() + 2000;
  while (Date.now() < deadline && readState() !== expected) await delay(25);
  const afterSourceEdit = readState();
  fs.writeFileSync(pulse, "d");
  const afterBarrier = expected.replace(" c ", " d ");
  await waitFor(() => readState() === afterBarrier, "independent rebuild sees the new content");
  console.log(JSON.stringify({ watchedAfterRotation, afterSourceEdit, afterIndependentEdit: readState() }));
} finally {
  const closed = build.exitCode === null && build.signalCode === null ? once(build, "close") : Promise.resolve();
  try { process.kill(-build.pid, "SIGTERM"); } catch (error) { if (error.code !== "ESRCH") throw error; }
  await closed;
  fs.rmSync(root, { recursive: true, force: true });
}
