import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { basename, join, resolve } from "node:path";
import { tmpdir } from "node:os";
import {
  mkdtempSync,
  mkdirSync,
  chmodSync,
  writeFileSync,
  utimesSync,
  readFileSync,
  rmSync,
} from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";
const { NativeWatcher } = createRequire(import.meta.url)(
  resolve(process.argv[2]),
);
const age = (path) => utimesSync(path, 1650000000, 1650000000);
assert.notEqual(process.getuid(), 0);

async function run(mode) {
  const root = mkdtempSync(join(tmpdir(), "watch-failure-"));
  const keep = join(root, "keep.js");
  const locked = join(root, "locked");
  const config = join(locked, "config.js");
  mkdirSync(locked);
  for (const f of [keep, config]) {
    writeFileSync(f, "1");
    age(f);
  }
  chmodSync(locked, 0o111);
  const more = [];
  if (mode === "during" || mode === "quiet") {
    for (let i = 0; i < 512; i++) {
      const file = join(root, "p" + i + ".js");
      writeFileSync(file, "1");
      age(file);
      more.push(file);
    }
  }
  const start = Promise.withResolvers();
  const watcher = new NativeWatcher({
    aggregateTimeout: 30,
    ignored(p) {
      if (more.length && p === more[10]) start.resolve();
      return false;
    },
  });
  const logs = [[], [], []];
  function watch(i, files) {
    watcher.watch(
      [files, []],
      [[], []],
      [[], []],
      BigInt(Date.now()),
      (err, res) => {
        if (err) {
          assert.match(err.message, /Permission denied/);
          logs[i].push("EACCES");
          return;
        }
        for (const p of res.changedFiles) logs[i].push("change:" + basename(p));
        for (const p of res.removedFiles) logs[i].push("delete:" + basename(p));
      },
      ({ kind, path }) => logs[i].push("raw-" + kind + ":" + basename(path)),
    );
  }
  try {
    watch(0, [keep]);
    await sleep(200);
    assert(
      watcher
        .collectTimeInfoEntries()
        .fileTimestamps.entries.some((e) => e.path === keep),
    );
    assert.deepEqual(logs[0], []);
    if (mode !== "retained") watcher.pause();
    watch(1, [config, ...more]);
    if (mode === "during") {
      await start.promise;
      writeFileSync(keep, "updated");
    }
    for (let i = 0; i < 300 && !logs[1].includes("EACCES"); i++)
      await sleep(10);
    assert(logs[1].includes("EACCES"));
    await sleep(200);
    assert.equal(readFileSync(config, "utf8"), "1");
    if (mode === "retained") writeFileSync(keep, "updated");
    if (mode === "retry") watch(2, []);
    await sleep(350);
    const pending = watcher
      .peekAggregated()
      .changedFiles.map((p) => basename(p));
    const snapshot = watcher.collectTimeInfoEntries().fileTimestamps;
    const keepEntry = snapshot.entries.find((e) => e.path === keep);
    if (mode === "retained" || mode === "during")
      assert(keepEntry.timestamp > 1650000000000);
    return { logs, pending };
  } finally {
    await watcher.close();
    chmodSync(locked, 0o700);
    rmSync(root, { recursive: true });
  }
}
const results = {};
for (const mode of ["retained", "retry", "quiet", "during"])
  results[mode] = await run(mode);
console.log(JSON.stringify(results));
