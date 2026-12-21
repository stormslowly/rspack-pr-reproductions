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
  renameSync,
  lutimesSync,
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
async function run(binary, delay = true) {
  const root = mkdtempSync(tmpdir() + "/wp-");
  const ctx = root + "/ctx",
    a = root + "/one/a.js",
    b = root + "/two/b.js",
    c = root + "/three/c.js",
    link = ctx + "/link.js";
  mkdirSync(ctx);
  mkdirSync(root + "/one");
  mkdirSync(root + "/two");
  writeFileSync(a, "a");
  writeFileSync(b, "b");
  mkdirSync(root + "/three");
  writeFileSync(c, "c");
  symlinkSync(a, link);
  const file = true,
    path = link;
  lutimesSync(link, 1, 1);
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
    const w = new Watchpack({
      followSymlinks: true,
      ignored: () => false,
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
      else if (action === "release") return;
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
  if (!delay) await cmd("release");
  await cmd("watch");
  await wait(450);
  await cmd("snapshot");
  stage = "switch";
  symlinkSync(b, root + "/next");

  renameSync(root + "/next", link);
  assert.equal(realpathSync(link), b);
  await wait(450);
  await cmd("snapshot");

  stage = "unwatch";
  await cmd("unwatch");
  symlinkSync(c, root + "/next");
  lutimesSync(root + "/next", 1, 1);
  renameSync(root + "/next", link);
  assert.equal(realpathSync(link), c);
  stage = "renew";
  await cmd("watch");
  await wait(300);
  await cmd("refresh");
  await wait(250);
  await cmd("snapshot");
  stage = "late";
  if (delay) await cmd("release");
  await wait(350);
  await cmd("snapshot");
  assert.equal(realpathSync(link), c);
  stage = "C";
  writeFileSync(c, "edit c");
  await wait(350);
  stage = "B";
  writeFileSync(b, "updated");
  await wait(400);
  stage = "A";
  writeFileSync(a, "updated");
  await wait(400);
  stage = "stop";
  await cmd("unwatch");
  await cmd("close");
  rmSync(root, { recursive: true });
  return log;
}
const [reference, control, pr, immediate] = await Promise.all([
  run(null),
  run(base),
  run(head),
  run(head, false),
]);
for (const [label, lines] of Object.entries({
  watchpack: reference,
  base: control,
  head: pr,
  immediate,
})) {
  console.log(
    label,
    lines
      .filter(
        (l) =>
          !l.startsWith("initial") &&
          (!l.includes("snapshot") || l.includes("b.js") || l.includes("c.js")),
      )
      .join("; ") || "(quiet)",
  );
}
clearTimeout(timeout);

const has = (lines, prefix) => lines.some((line) => line.startsWith(prefix));
assert(pr.includes("switch waiting"));
assert(has(pr, "renew snapshot three/c.js "));
assert(!has(pr, "renew snapshot two/b.js "));
assert(has(pr, "late snapshot two/b.js "));
assert(!has(pr, "late snapshot three/c.js "));
assert(has(immediate, "late snapshot three/c.js "));
for (const lines of [reference, control, pr, immediate]) {
  for (const kind of ["change", "changed"]) {
    assert.equal(
      lines.includes("C " + kind + " ctx/link.js"),
      lines === reference || lines === immediate,
    );
    assert.equal(lines.includes("B " + kind + " ctx/link.js"), lines === pr);
    assert(!lines.includes("A " + kind + " ctx/link.js"));
  }
}
