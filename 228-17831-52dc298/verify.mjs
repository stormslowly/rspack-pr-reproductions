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
  unlinkSync,
  renameSync,
  realpathSync,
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
    b = root + "/two/b.js",
    link = ctx + "/link.js";
  mkdirSync(ctx);
  mkdirSync(root + "/one");
  mkdirSync(root + "/two");
  writeFileSync(a, "a");
  writeFileSync(b, "b");
  symlinkSync(a, link);
  const file = false,
    path = ctx;
  const log = [];
  let stage = "initial";
  const record = (line) =>
    log.push(stage + " " + line.replaceAll(root + "/", ""));
  let cmd;
  if (binary) {
    const child = spawn(resolve(binary), [file ? "file" : "dir", path], {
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
    const w = new Watchpack({ followSymlinks: true, aggregateTimeout: 50 });
    for (const event of ["change", "remove"])
      w.on(event, (p) => record(event + " " + p));
    w.on("aggregated", (changes, removes) => {
      for (const p of changes) record("changed " + p);
      for (const p of removes) record("removed " + p);
    });
    cmd = async (action) => {
      if (action === "close") w.close();
      else if (action === "snapshot") {
        for (const [p, v] of w.getTimeInfoEntries())
          record("snapshot " + p + " " + JSON.stringify(v));
      } else {
        const ready = once(w, "ready");
        w.watch({
          [file ? "files" : "directories"]: action === "unwatch" ? [] : [path],
          startTime: Date.now(),
        });
        await ready;
      }
    };
  }
  await cmd("watch");
  await wait(450);
  await cmd("snapshot");
  stage = "switch";
  symlinkSync(b, root + "/next");

  renameSync(root + "/next", link);
  assert.equal(realpathSync(link), b);
  await wait(450);
  await cmd("snapshot");

  stage = "unlink";
  unlinkSync(link);
  await wait(500);
  await cmd("snapshot");
  stage = "sibling";
  writeFileSync(ctx + "/sibling.js", "check");
  await wait(350);
  stage = "stop";
  await cmd("unwatch");
  await cmd("close");
  rmSync(root, { recursive: true });
  return log;
}
const [reference, control, pr] = await Promise.all([null, base, head].map(run));
for (const [label, lines] of Object.entries({
  watchpack: reference,
  base: control,
  head: pr,
})) {
  console.log(
    label,
    lines
      .filter(
        (l) =>
          !l.startsWith("initial") &&
          (!l.includes("snapshot") || l.includes("link.js")),
      )
      .join("; ") || "(quiet)",
  );
}
clearTimeout(timeout);

const timestamp = (lines, stage) =>
  lines.some(
    (l) =>
      l.startsWith(stage + " snapshot ctx/link.js ") && l.includes("timestamp"),
  );
for (const lines of [reference, control, pr]) {
  assert(timestamp(lines, "initial"));
  assert(lines.includes("switch changed ctx"));
  assert.equal(timestamp(lines, "switch"), lines !== pr);
  assert.equal(lines.includes("unlink changed ctx"), lines !== pr);
  assert.equal(
    lines.some((l) => /^unlink (change|context-remove) ctx\/link.js$/.test(l)),
    lines !== pr,
  );
  assert(!timestamp(lines, "unlink"));
  assert(lines.includes("sibling changed ctx"));
}
