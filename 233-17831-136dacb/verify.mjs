import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { createInterface } from "node:readline";
import { createRequire } from "node:module";
import { setTimeout as wait } from "node:timers/promises";
import { resolve } from "node:path";
import {
  mkdtempSync,
  mkdirSync,
  writeFileSync,
  symlinkSync,
  rmSync,
} from "node:fs";
import { tmpdir } from "node:os";
const { BASE_BIN: base, HEAD_BIN: head, WATCHPACK: wp } = process.env;
assert(base && head && wp, "Set BASE_BIN, HEAD_BIN and WATCHPACK");
assert.equal(process.platform, "linux");
const timeout = setTimeout(() => {
  console.error("Timed out");
  process.exit(1);
}, 15000);
const Watchpack = createRequire(import.meta.url)(resolve(wp));
async function run(binary) {
  const root = mkdtempSync(tmpdir() + "/wp-");
  const ctx = root + "/ctx",
    app = root + "/app",
    path = app + "/alias",
    virtual = path + "/virtual.js";
  mkdirSync(ctx);
  mkdirSync(app);
  symlinkSync(ctx, path);
  const log = [];
  let stage = "initial";
  const record = (line) =>
    log.push(stage + " " + line.replaceAll(root + "/", ""));
  let cmd;
  if (binary) {
    const child = spawn(resolve(binary), [path, virtual, app], {
      stdio: ["pipe", "pipe", "inherit"],
    });
    const stream = createInterface({ input: child.stdout });
    let ack;
    stream.on("line", (line) => (line === "done" ? ack() : record(line)));
    cmd = async (action) => {
      if (action === "close") {
        child.stdin.end("close\n");
        const [code] = await once(child, "exit");
        if (code !== 0) throw new Error("exit " + code);
      } else
        await new Promise((resolve) => {
          ack = resolve;
          child.stdin.write(action + "\n");
        });
    };
  } else {
    const w = new Watchpack({
      followSymlinks: true,

      aggregateTimeout: 50,
    });
    for (const event of ["change", "remove"])
      w.on(event, (p) => record(event + " " + p));
    w.on("aggregated", (changes, removes) => {
      for (const p of changes) record("changed " + p);
      for (const p of removes) record("removed " + p);
    });
    cmd = async (action) => {
      if (action === "close") w.close();
      else if (action === "inject")
        w._onChange(path, Date.now(), virtual, "plugin", "change");
      else {
        const ready = once(w, "ready");
        w.watch({
          directories: action === "unwatch" ? [] : [path, app],
          startTime: Date.now(),
        });
        await ready;
      }
    };
  }
  await cmd("watch");
  await wait(450);

  stage = "injected";
  await cmd("inject");
  await wait(500);
  stage = "disk";
  writeFileSync(ctx + "/real.js", "check");
  await wait(400);
  stage = "stop";
  await cmd("unwatch");
  await cmd("close");
  rmSync(root, { recursive: true });
  return log;
}

const [reference, control, pr] = await Promise.all([null, base, head].map(run));
clearTimeout(timeout);
for (const [label, lines] of Object.entries({
  watchpack: reference,
  base: control,
  head: pr,
})) {
  const injected = lines.filter((l) => l.startsWith("injected "));
  console.log(label, injected.join("; "));
  const raw = injected.filter((l) => l.endsWith(" app/alias/virtual.js"));
  assert.equal(raw.length, lines === pr ? 2 : 1);
  assert(injected.includes("injected changed app/alias"));
  assert.equal(injected.includes("injected changed app"), lines === pr);
  assert(lines.includes("disk changed app/alias"));
}
