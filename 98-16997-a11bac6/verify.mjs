import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { once } from "node:events";
import fs from "node:fs";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";

const fixture = import.meta.dirname;
if (!fs.existsSync(path.join(fixture, "node_modules/.bin/rspack"))) {
  console.error("Run bash link.sh /absolute/path/to/rspack first.");
  process.exit(1);
}

async function observe() {
  const load = createRequire(import.meta.url);
  const cli = fs.realpathSync(path.join(fixture, "node_modules/.bin/rspack"));
  const loader = path.resolve(path.dirname(cli), "../../../crates/node_binding/binding.js");
  const binding = fs.realpathSync(process.env.NAPI_RS_NATIVE_LIBRARY_PATH);
  assert.strictEqual(load(loader).NativeWatcher, load(binding).NativeWatcher);
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "nested-watch-alias-"));
  const at = (...names) => path.join(root, ...names);
  for (const dir of ["real", "target", "signals"]) fs.mkdirSync(at(dir));
  fs.writeFileSync(at("real", "keep.js"), "initial");
  fs.symlinkSync(at("real"), at("context"), "dir");
  fs.symlinkSync(at("target"), at("real", "sub"), "dir");
  fs.symlinkSync(at("target"), at("other-name"), "dir");
  const stage = at("signals", "stage");
  const pulse = at("signals", "pulse");
  fs.writeFileSync(stage, "1");
  fs.writeFileSync(pulse, "a");
  const child = spawn("npm", ["run", "build"], {
    cwd: fixture, env: { ...process.env, ALIAS_CASE_ROOT: root },
    detached: true, stdio: ["ignore", "pipe", "pipe"],
  });
  let log = "";
  for (const stream of [child.stdout, child.stderr]) {
    stream.on("data", data => { log = (log + data).slice(-5000); });
  }
  const asset = at("dist", "state.txt");
  const current = () => fs.existsSync(asset) ? fs.readFileSync(asset, "utf8") : "";
  async function waitFor(condition, label) {
    const end = Date.now() + 12000;
    while (!condition()) {
      assert.ok(child.exitCode === null && Date.now() < end, label + "\n" + log);
      await delay(15);
    }
  }
  try {
    await waitFor(() => current() === "1 a link initial", "first emit");
    fs.writeFileSync(pulse, "b");
    await waitFor(() => current() === "1 b link initial", "initial watches ready");
    fs.writeFileSync(stage, "2");
    await waitFor(() => current() === "2 b link initial" && fs.existsSync(at("scanned")), "aliased parent context ready");
    fs.writeFileSync(pulse, "c");
    await waitFor(() => current() === "2 c link initial", "stage-two registration");
    await delay(150);
    fs.unlinkSync(at("real", "sub"));
    assert.ok(!fs.existsSync(at("context", "sub")));
    const end = Date.now() + 2000;
    while (Date.now() < end && current() !== "2 c absent initial") await delay(20);
    const afterUnlink = current();
    fs.writeFileSync(at("real", "ordinary.txt"), "new sibling");
    await waitFor(() => current() === "2 c absent sibling", "ordinary sibling invalidates the retained context");
    return { afterUnlink, afterSibling: current() };
  } finally {
    const closed = child.exitCode === null && child.signalCode === null ? once(child, "close") : Promise.resolve();
    try { process.kill(-child.pid, "SIGTERM"); } catch (error) { if (error.code !== "ESRCH") throw error; }
    await closed;
    fs.rmSync(root, { recursive: true, force: true });
  }
}

if (process.argv[2] === "--trial") {
  console.log(JSON.stringify(await observe()));
} else {
  const [base = "../base/rspack.linux-x64-gnu.node", head = "../head/rspack.linux-x64-gnu.node"] = process.argv.slice(2);
  const script = fileURLToPath(import.meta.url);
  for (const [side, binary] of [["base", base], ["head", head], ["head", head], ["base", base]]) {
    const env = { ...process.env, NAPI_RS_NATIVE_LIBRARY_PATH: fs.realpathSync(binary) };
    const raw = execFileSync(process.execPath, [script, "--trial"], { env, encoding: "utf8", timeout: 45000 });
    const row = JSON.parse(raw);
    console.log(side, JSON.stringify(row));
    assert.equal(row.afterUnlink, side === "base" ? "2 c absent initial" : "2 c link initial");
    assert.equal(row.afterSibling, "2 c absent sibling");
  }
}
