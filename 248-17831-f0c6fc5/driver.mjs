import { spawn } from "node:child_process";
import { once } from "node:events";
import { createInterface } from "node:readline";
import { createRequire } from "node:module";
import { setTimeout as wait } from "node:timers/promises";
import { resolve } from "node:path";
import fs from "node:fs";
import { tmpdir } from "node:os";
import assert from "node:assert/strict";
const { BASE_BIN: base, HEAD_BIN: head, WATCHPACK: wp } = process.env;
assert(base && head && wp);
const Watchpack = createRequire(import.meta.url)(resolve(wp));
export async function run(binary, scenario) {
  const root = fs.mkdtempSync(tmpdir() + "/wp-");
  const path = (s) => root + "/" + s;
  const log = [];
  let stage = "init";
  const record = (line) =>
    log.push(stage + " " + line.replaceAll(root + "/", ""));
  let cmd;
  if (binary) {
    const child = spawn(resolve(binary), [], {
      stdio: ["pipe", "pipe", "inherit"],
    });
    const stream = createInterface({ input: child.stdout });
    let ack;
    stream.on("line", (line) => (line === "done" ? ack() : record(line)));
    cmd = async (action, files = [], dirs = [], missing = []) => {
      if (action === "close") {
        child.stdin.end("close\n");
        const [code] = await once(child, "exit");
        assert.equal(code, 0);
      } else
        await new Promise((resolve) => {
          ack = resolve;
          child.stdin.write(
            [action, files.join(","), dirs.join(","), missing.join(",")].join(
              "|",
            ) + "\n",
          );
        });
    };
  } else {
    const w = new Watchpack({ followSymlinks: true, aggregateTimeout: 50 });
    let startTime = Date.now();
    w.on("error", (err) => record("error " + err.code));
    for (const event of ["change", "remove"])
      w.on(event, (p) => record(event + " " + p));
    w.on("aggregated", (changed, removed) => {
      for (const p of changed) record("changed " + p);
      for (const p of removed) record("removed " + p);
    });
    cmd = async (action, files = [], directories = [], missing = []) => {
      if (action === "close") w.close();
      else if (action === "begin") startTime = Date.now();
      else if (action === "pause") w.pause();
      else if (action === "drain") {
        const agg = w.getAggregated();
        record(
          "pending " + JSON.stringify([[...agg.changes], [...agg.removals]]),
        );
      } else if (action === "snapshot") {
        const files = new Map(),
          dirs = new Map();
        w.collectTimeInfoEntries(files, dirs);
        for (const [p, v] of files)
          record("file " + p + " " + JSON.stringify(v));
        for (const [p, v] of dirs) record("dir " + p + " " + JSON.stringify(v));
      } else {
        const ready = new Promise((done) => w.once("ready", done));
        w.watch({ files, directories, missing, startTime });
        await ready;
      }
    };
  }
  const step = async (name, action, delay = 300) => {
    stage = name;
    await action();
    await wait(delay);
  };
  const watch = (files = [], dirs = [], missing = []) =>
    cmd("watch", files.map(path), dirs.map(path), missing.map(path));
  try {
    await scenario({ path, cmd, step, watch, wait, fs, log });
    stage = "stop";
    await watch();
  } finally {
    await cmd("close");
    fs.rmSync(root, { recursive: true });
  }
  return log;
}
export async function compare(scenario) {
  const [reference, control, pr] = await Promise.all(
    [null, base, head].map((binary) => run(binary, scenario)),
  );
  return { watchpack: reference, base: control, head: pr };
}
