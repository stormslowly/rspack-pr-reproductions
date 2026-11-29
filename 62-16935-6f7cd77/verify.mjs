import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const fileMtime = 1600000000;
const milliseconds = fileMtime * 1000;

async function observe(backend) {
  const useWatchpack = backend === "watchpack";
  const root = fs.mkdtempSync(
    path.join(os.tmpdir(), "rspack-withdraw-after-move-"),
  );
  const parent = path.join(root, "templates");
  const inner = path.join(parent, "parts");
  const nested = path.join(inner, "nested");
  const leaf = path.join(nested, "theme.txt");
  const checkpoint = path.join(root, "checkpoint");
  const checkpointFile = path.join(checkpoint, "marker");
  const readyFile = path.join(root, "ready");
  const sentinel = path.join(root, "sentinel");
  fs.mkdirSync(nested, { recursive: true });
  fs.mkdirSync(checkpoint);
  for (const file of [leaf, checkpointFile, readyFile, sentinel]) {
    fs.writeFileSync(file, "initial");
    fs.utimesSync(file, fileMtime, fileMtime);
  }
  for (const dir of [nested, inner, parent, checkpoint])
    fs.utimesSync(dir, fileMtime, fileMtime);

  const changes = new Set();
  const pause = new Int32Array(new SharedArrayBuffer(4));
  let moving = false,
    sawRemoval = false,
    updatesFinished = false,
    failure;
  const options = { aggregateTimeout: 25, followSymlinks: false };
  const watcher = useWatchpack
    ? new (require("watchpack"))(options)
    : new (require(fs.realpathSync(backend)).NativeWatcher)({
        ...options,
        ignored(name) {
          if (moving && !sawRemoval && name === inner) {
            sawRemoval = true;
            // The native owner can finish both queued withdrawals while the
            // inotify event waits for this predicate, which accepts every path.
            const end = Date.now() + 4000;
            while (
              recordedTimestamp(checkpointFile) != null &&
              Date.now() < end
            )
              Atomics.wait(pause, 0, 0, 2);
            updatesFinished = recordedTimestamp(checkpointFile) == null;
          }
          return false;
        },
      });
  if (useWatchpack) {
    assert.equal(require("watchpack/package.json").version, "2.6.4");
    watcher.on("aggregated", (changed) => {
      for (const file of changed) changes.add(file);
    });
  }
  const aggregate = (error, batch) => {
    if (error) failure = error;
    else for (const file of batch.changedFiles) changes.add(file);
  };
  function update(cycle) {
    const remaining = [
      [parent, inner, checkpoint],
      [parent, checkpoint],
      [parent],
    ];
    if (useWatchpack) {
      watcher.watch({
        files: [sentinel],
        directories: remaining[cycle],
        missing: [readyFile],
        startTime: Date.now(),
      });
    } else {
      watcher.watch(
        cycle ? [[], []] : [[sentinel], []],
        cycle ? [[], [cycle === 1 ? inner : checkpoint]] : [remaining[0], []],
        cycle ? [[], []] : [[readyFile], []],
        BigInt(Date.now()),
        aggregate,
        () => {},
      );
    }
  }
  function maps() {
    if (useWatchpack) {
      const files = new Map(),
        directories = new Map();
      watcher.collectTimeInfoEntries(files, directories);
      return { files, directories };
    }
    const snapshot = watcher.collectTimeInfoEntries();
    function entries(table) {
      const result = new Map(table.entries.map((row) => [row.path, row]));
      for (const name of table.missing) result.set(name, null);
      return result;
    }
    return {
      files: entries(snapshot.fileTimestamps),
      directories: entries(snapshot.directoryTimestamps),
    };
  }
  function recordedTimestamp(name) {
    return maps().files.get(name)?.timestamp;
  }
  function subtreeState() {
    const { files, directories } = maps();
    assert.equal(fs.existsSync(leaf), false);
    return {
      fileListed: files.has(leaf),
      timestamp: files.get(leaf)?.timestamp ?? null,
      directoryListed: directories.has(nested),
    };
  }
  async function until(predicate, description) {
    const end = Date.now() + 10000;
    while (!predicate()) {
      if (failure) throw failure;
      if (Date.now() >= end)
        throw new Error("Timed out waiting for " + description);
      await delay(10);
    }
  }
  try {
    await delay(2100);
    update(0);
    await until(
      () =>
        recordedTimestamp(leaf) === milliseconds &&
        recordedTimestamp(checkpointFile) &&
        recordedTimestamp(readyFile),
      "the initial scan",
    );
    await delay(100);
    changes.clear();
    moving = true;
    fs.renameSync(inner, path.join(root, "archived"));
    update(1);
    // This unrelated withdrawal is a FIFO completion marker for the preceding one.
    update(2);
    await until(
      () => changes.has(parent) && recordedTimestamp(checkpointFile) == null,
      "the parent event and the withdrawals",
    );
    if (!useWatchpack) assert.ok(sawRemoval && updatesFinished);
    await delay(150);
    fs.writeFileSync(sentinel, "edited");
    await until(() => changes.has(sentinel), "the independent sentinel edit");
    await delay(100);
    assert.ok(!fs.existsSync(inner));
    const afterMove = subtreeState();
    changes.clear();
    fs.mkdirSync(inner);
    await until(() => changes.has(parent), "creation of an empty replacement");
    await delay(150);
    assert.deepEqual(fs.readdirSync(inner), []);
    return { afterMove, afterEmptyReplacement: subtreeState() };
  } finally {
    await watcher.close();
    fs.rmSync(root, { recursive: true, force: true });
  }
}

if (process.argv[2] === "--one") {
  console.log(JSON.stringify(await observe(process.argv[3])));
} else {
  const [base, head] = process.argv.slice(2);
  assert.ok(
    base && head,
    "Install watchpack@2.6.4 and run node verify.mjs BASE.node HEAD.node",
  );
  const run = (backend) =>
    JSON.parse(
      execFileSync(
        process.execPath,
        [fileURLToPath(import.meta.url), "--one", backend],
        { encoding: "utf8", timeout: 45000 },
      ),
    );
  const result = {
    base: run(base),
    head: run(head),
    watchpack: run("watchpack"),
  };
  console.log(JSON.stringify(result));
  const swept = { fileListed: false, timestamp: null, directoryListed: false };
  const stale = {
    fileListed: true,
    timestamp: milliseconds,
    directoryListed: true,
  };
  assert.deepEqual(result.base, {
    afterMove: swept,
    afterEmptyReplacement: swept,
  });
  assert.deepEqual(result.watchpack, result.base);
  assert.deepEqual(result.head, {
    afterMove: stale,
    afterEmptyReplacement: stale,
  });
}
