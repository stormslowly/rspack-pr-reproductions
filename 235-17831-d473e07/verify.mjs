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
  appendFileSync,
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
    a = root + "/one/a.js",
    link = ctx + "/link.js";
  mkdirSync(ctx);
  mkdirSync(root + "/one");

  writeFileSync(a, "a");

  symlinkSync(a, link);
  const path = link;
  const log = [];
  let stage = "initial";
  const record = (line) =>
    log.push(stage + " " + line.replaceAll(root + "/", ""));
  let cmd;
  if (binary) {
    const child = spawn(resolve(binary), [path], {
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
    let disabled = false;
    const w = new Watchpack({
      ignored: (candidate) => disabled && candidate === link,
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
      else if (action === "disable") disabled = true;
      else if (action === "enable") disabled = false;
      else if (action === "snapshot") {
        for (const [p, v] of w.getTimeInfoEntries())
          record("snapshot " + p + " " + JSON.stringify(v));
      } else {
        const ready = once(w, "ready");
        w.watch({
          files: action === "unwatch" ? [] : [path],
          startTime: Date.now(),
        });
        await ready;
      }
    };
  }
  await cmd("watch");
  await wait(450);
  await cmd("snapshot");

  stage = "before";
  appendFileSync(a, "1");
  await wait(350);
  stage = "exclude";
  await cmd("disable");
  await cmd("refresh");
  await wait(350);
  await cmd("snapshot");
  stage = "ignored";
  appendFileSync(a, "2");
  await wait(350);
  stage = "include";
  await cmd("enable");
  await cmd("refresh");
  await wait(350);
  stage = "after";
  appendFileSync(a, "3");
  await wait(350);
  stage = "stop";
  await cmd("unwatch");
  await cmd("close");
  rmSync(root, { recursive: true });
  return log;
}

const [reference, control, pr] = await Promise.all([null, base, head].map(run));
clearTimeout(timeout);
for (const [name, lines] of Object.entries({
  watchpack: reference,
  base: control,
  head: pr,
})) {
  const edits = lines.filter((l) => /^(before|ignored|after) /.test(l));
  console.log(name, edits);
  for (const action of ["change", "changed"]) {
    for (const stage of ["before", "ignored", "after"]) {
      const expected = stage === "ignored" ? lines === pr : lines !== control;
      assert.equal(
        edits.includes(stage + " " + action + " ctx/link.js"),
        expected,
      );
    }
  }
  assert(!edits.some((l) => l.includes("remove")));
}
