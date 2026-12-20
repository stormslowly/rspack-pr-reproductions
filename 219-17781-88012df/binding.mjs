import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { basename, join, resolve } from "node:path";
import { tmpdir } from "node:os";
import {
  mkdtempSync,
  mkdirSync,
  writeFileSync,
  utimesSync,
  rmdirSync,
  rmSync,
} from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";

const { NativeWatcher } = createRequire(import.meta.url)(
  resolve(process.argv[2]),
);
const empty = [[], []];
const temp = mkdtempSync(join(tmpdir(), "registration-"));
const age = (path) => utimesSync(path, 1_650_000_000, 1_650_000_000);
const add = (...paths) => [paths, []];

function register(watcher, files, dirs, missing, log) {
  watcher.watch(
    files,
    dirs,
    missing,
    BigInt(Date.now()),
    (err, result) => {
      assert.ifError(err);
      for (const item of result.changedFiles)
        log.push("change:" + basename(item));
      for (const item of result.removedFiles)
        log.push("delete:" + basename(item));
    },
    ({ path, kind }) => log.push("raw-" + kind + ":" + basename(path)),
  );
}

async function waitFor(predicate) {
  for (let i = 0; i < 250; i++) {
    if (predicate()) return;
    await sleep(10);
  }
  throw new Error("Registration did not finish");
}

async function withdraw() {
  const old = join(temp, "old.js");
  const out = join(temp, "out");
  mkdirSync(out);
  writeFileSync(old, "first");
  age(old);
  const next = Array.from({ length: 512 }, (_, i) => join(out, i + ".js"));
  for (const file of next) {
    writeFileSync(file, "1");
    age(file);
  }
  const began = Promise.withResolvers();
  let checked = 0;
  const watcher = new NativeWatcher({
    aggregateTimeout: 30,
    ignored(path) {
      if (path.startsWith(out + "/")) {
        checked++;
        if (path === next[0]) began.resolve();
      }
      return false;
    },
  });
  const first = [],
    second = [];
  const paths = () =>
    watcher.collectTimeInfoEntries().fileTimestamps.entries.map((e) => e.path);
  try {
    register(watcher, add(old), empty, empty, first);
    await waitFor(() => paths().includes(old));
    await sleep(100);
    watcher.pause();
    register(watcher, [next, [old]], empty, empty, second);
    await began.promise;
    assert(checked < next.length);
    writeFileSync(old, "edited");
    await waitFor(
      () => checked >= next.length && paths().includes(next.at(-1)),
    );
    await sleep(250);
    assert(!paths().includes(old));
  } finally {
    await watcher.close();
  }
  return { first, second, checked };
}

async function slash(slash) {
  const file = join(temp, "absent");
  const marker = join(temp, "marker.js");
  writeFileSync(marker, "marker");
  age(marker);
  const watcher = new NativeWatcher({ aggregateTimeout: 30 });
  const log = [];
  try {
    register(watcher, add(file, marker), empty, add(file + slash), log);
    await waitFor(() =>
      watcher
        .collectTimeInfoEntries()
        .fileTimestamps.entries.some((e) => e.path === marker),
    );
    await sleep(350);
    assert(
      watcher.collectTimeInfoEntries().fileTimestamps.missing.includes(file),
    );
  } finally {
    await watcher.close();
  }
  return log;
}
async function gap(ignore) {
  const parent = join(temp, ignore ? "parent" : "direct");
  const skip = join(parent, "skip");
  const leaf = join(skip, "leaf");
  mkdirSync(leaf, { recursive: true });
  for (const p of [parent, skip, leaf]) age(p);
  const watcher = new NativeWatcher({
    aggregateTimeout: 30,
    ignored: (p) => ignore && p === skip,
  });
  const log = [];
  try {
    register(watcher, empty, add(parent, leaf), empty, log);
    await waitFor(() =>
      watcher
        .collectTimeInfoEntries()
        .directoryTimestamps.entries.some((e) => e.path === leaf),
    );
    await sleep(150);
    if (ignore) assert.deepEqual(log, []);
    log.length = 0;
    rmdirSync(leaf);
    await sleep(350);
    assert(
      watcher
        .collectTimeInfoEntries()
        .directoryTimestamps.missing.includes(leaf),
    );
  } finally {
    await watcher.close();
  }
  return log;
}
try {
  console.log(
    JSON.stringify({
      withdraw: await withdraw(),
      exact: await slash(""),
      slash: await slash("/"),
      direct: await gap(false),
      gap: await gap(true),
    }),
  );
} finally {
  rmSync(temp, { recursive: true });
}
