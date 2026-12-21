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
  utimesSync,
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
async function run(binary, mode) {
  const root = mkdtempSync(tmpdir() + "/wp-");
  const ctx = root + "/ctx",
    path = root + "/alias",
    virtual = path + "/virtual.js";
  mkdirSync(ctx);
  symlinkSync(ctx, path);
  utimesSync(ctx, 1, 1);
  const log = [];
  let stage = "initial";
  const record = (line) =>
    log.push(stage + " " + line.replaceAll(root + "/", ""));
  let cmd;
  if (binary) {
    const child = spawn(resolve(binary), [path, virtual, ctx, mode], {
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
    let start = Date.now();
    const w = new Watchpack({
      followSymlinks: true,
      ignored: mode === "ignored" ? ctx + "/virtual.js" : undefined,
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
      else if (action === "begin") start = Date.now();
      else if (action === "inject")
        w._onChange(path, Date.now(), virtual, "plugin", "change");
      else if (action === "snapshot") {
        for (const [p, v] of w.getTimeInfoEntries())
          record("snapshot " + p + " " + JSON.stringify(v));
      } else {
        const ready = once(w, "ready");
        w.watch({
          directories:
            action === "unwatch"
              ? []
              : action === "attach"
                ? [path, ctx]
                : [path],
          startTime: start,
        });
        await ready;
      }
    };
  }
  await cmd("watch");
  await wait(450);
  await cmd("snapshot");

  await cmd("begin");
  await wait(60);
  stage = "injected";
  if (mode !== "quiet") await cmd("inject");
  await wait(500);
  await cmd("snapshot");
  stage = "attach";
  await cmd("attach");
  await wait(450);
  await cmd("snapshot");
  stage = "disk";
  writeFileSync(ctx + "/real.js", "check");
  await wait(400);
  stage = "stop";
  await cmd("unwatch");
  await cmd("close");
  rmSync(root, { recursive: true });
  return log;
}
for (const mode of ["quiet", "single", "ignored"]) {
  console.log(mode);
  const [reference, control, pr] = await Promise.all(
    [null, base, head].map((b) => run(b, mode)),
  );
  for (const [label, lines] of Object.entries({
    watchpack: reference,
    base: control,
    head: pr,
  })) {
    const events = lines.filter(
      (l) => !l.includes("snapshot") && !l.startsWith("initial"),
    );
    console.log(label, events.join("; "));
    const stale = lines === pr && mode !== "quiet";
    assert.equal(lines.includes("injected changed alias"), mode !== "quiet");
    assert(!lines.includes("injected changed ctx"));
    assert.equal(lines.includes("attach change ctx"), stale);
    assert.equal(lines.includes("attach changed ctx"), stale);
    assert(lines.includes("disk changed alias"));
    assert(lines.includes("disk changed ctx"));
    if (lines !== reference) {
      const timestamp = lines.find((l) => l.startsWith("attach snapshot ctx "));
      const time = Number(timestamp.match(/safe_time: (\d+)/)[1]);
      assert.equal(time > 10000, stale);
    }
  }
}
clearTimeout(timeout);
