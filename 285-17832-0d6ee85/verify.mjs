import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { once } from "node:events";
import fs from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join, relative, resolve } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";

const [target, wp] = process.argv.slice(2);
assert(wp, "node verify.mjs <target directory> <watchpack directory>");
const Watchpack = createRequire(import.meta.url)(resolve(wp));
const root = fs.mkdtempSync(join(tmpdir(), "reparent-"));
const first = join(root, "src/first");
const second = join(first, "second");
const shared = join(root, "shared");
const file = join(shared, "m.js");
const rel = p => relative(first, p) || ".";

async function reference(move, pin = false) {
  const watcher = new Watchpack({ followSymlinks: true, aggregateTimeout: 40 });
  const raw = [], batches = [];
  watcher.on("change", p => raw.push(rel(p)));
  watcher.on("aggregated", paths => batches.push(...Array.from(paths, rel)));
  async function watch(dir) {
    const ready = once(watcher, "ready");
    const files = pin ? [join(second, "local.js")] : [];
    watcher.watch({ files, directories: [dir], startTime: Date.now() });
    await ready;
    await sleep(350);
  }
  try {
    const nodes = watcher.watcherManager.directoryWatchers;
    if (move) await watch(second);
    const before = nodes.get(second);
    await watch(first + "/");
    const entries = new Map();
    watcher.collectTimeInfoEntries(entries, new Map());
    const paths = [...entries.keys()].filter(p => p.endsWith("/m.js")).map(rel).sort();
    const reused = before === nodes.get(second);
    const sameScope = nodes.get(first).symlinkScope === nodes.get(second).symlinkScope;
    raw.length = batches.length = 0;
    fs.appendFileSync(file, "x");
    await sleep(400);
    console.log(JSON.stringify({ label: "watchpack", move, pin, paths, reused, sameScope, raw, batches }));
    assert.equal(reused, pin);
    assert.equal(sameScope, !pin);
    assert.equal(paths.length, pin ? 2 : 1);
    assert.deepEqual(batches, ["."]);
  } finally {
    watcher.close();
  }
}

function native(label, mode) {
  const bin = resolve(target, label, "debug/examples/hierarchy");
  const log = execFileSync(bin, [mode], { cwd: root, encoding: "utf8", timeout: 10000 });
  const [setup, edit] = log.split("EDIT\n");
  const paths = [...setup.matchAll(/^final (.*)$/gm)].map(m => rel(m[1]));
  const raw = [...edit.matchAll(/^change (.*)$/gm)].map(m => rel(m[1]));
  const batches = [...edit.matchAll(/^changed (.*)$/gm)].map(m => rel(m[1]));
  console.log(JSON.stringify({ label, mode, paths, raw, batches }));
  if (label === "base") {
    assert.deepEqual(paths, []);
    assert.deepEqual(batches, []);
  } else {
    if (mode === "move") {
      assert(setup.includes("initial " + join(second, "pkg/m.js")));
      assert.deepEqual(paths, ["link/m.js", "second/pkg/m.js"]);
    } else assert.equal(paths.length, 1);
    assert(raw.some(p => paths.includes(p)));
    assert.deepEqual(batches, ["."]);
  }
}

try {
  fs.mkdirSync(second, { recursive: true });
  fs.mkdirSync(shared);
  fs.writeFileSync(file, "initial");
  fs.writeFileSync(join(second, "local.js"), "source");
  fs.symlinkSync(shared, join(second, "pkg"));
  fs.symlinkSync(shared, join(first, "link"));
  for (const label of ["base", "head"]) {
    native(label, "fresh");
    native(label, "move");
  }
  await reference(false);
  await reference(true);
  await reference(true, true);
} finally {
  fs.rmSync(root, { recursive: true });
}
