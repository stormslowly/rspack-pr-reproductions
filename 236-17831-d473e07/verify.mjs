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
    b = root + "/one/b.js",
    link = ctx + "/link.js";
  mkdirSync(ctx);
  mkdirSync(root + "/one");

  writeFileSync(a, "a");
  writeFileSync(b, "b");
  for (let i = 1; i < 256; i++)
    writeFileSync(root + "/one/other-" + i + ".js", "sibling");
  symlinkSync(a, link);
  const path = ctx;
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
      else if (action === "snapshot") {
        for (const [p, v] of w.getTimeInfoEntries())
          record("snapshot " + p + " " + JSON.stringify(v));
      } else {
        const ready = once(w, "ready");
        w.watch({
          directories: action === "unwatch" ? [] : [path],
          startTime: Date.now(),
        });
        await ready;
      }
    };
  }
  await cmd("watch");
  await wait(450);
  await cmd("snapshot");

  stage = "sibling";
  appendFileSync(b, "1");
  await wait(350);
  stage = "target";
  appendFileSync(a, "1");
  await wait(350);
  await cmd("snapshot");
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
  for (const stage of ["initial", "target"]) {
    const rows = lines.filter((l) => l.startsWith(stage + " snapshot "));
    const external = rows.filter((l) => l.startsWith(stage + " snapshot one/"));
    console.log(name, stage, "total", rows.length, "external", external.length);
    assert(rows.some((l) => l.startsWith(stage + " snapshot ctx/link.js ")));
    assert.equal(external.length, lines === pr ? 257 : 0);
  }
  assert(!lines.some((l) => l.startsWith("sibling ")));
  assert.equal(lines.includes("target changed ctx"), lines !== control);
  assert.equal(lines.includes("target change ctx/link.js"), lines !== control);
}
