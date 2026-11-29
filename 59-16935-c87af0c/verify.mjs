import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";

const seconds = 1600000000;
async function observe(binding, linkFirst) {
  const { NativeWatcher } = createRequire(import.meta.url)(
    fs.realpathSync(binding),
  );
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "rspack-sibling-link-"));
  const parent = path.join(root, "templates");
  const target = path.join(parent, "shared"),
    link = path.join(parent, "alias");
  const watcher = new NativeWatcher({
    followSymlinks: true,
    aggregateTimeout: 25,
  });
  let failure;
  try {
    fs.mkdirSync(target, { recursive: true });
    fs.symlinkSync(target, link, "dir");
    for (const dir of [target, parent]) fs.utimesSync(dir, seconds, seconds);
    fs.lutimesSync(link, seconds, seconds);
    const markers = ["start", "second", "third"].map((name) =>
      path.join(root, name),
    );
    for (const marker of markers) {
      fs.writeFileSync(marker, "");
      fs.utimesSync(marker, seconds, seconds);
    }
    await delay(2100);
    async function update(files, dirs, remove, marker) {
      watcher.watch(
        [files, []],
        [dirs, remove],
        [[marker], []],
        BigInt(Date.now()),
        (error) => {
          if (error) failure = error;
        },
        () => {},
      );
      const deadline = Date.now() + 10000;
      while (
        !watcher
          .collectTimeInfoEntries()
          .fileTimestamps.entries.some(
            (row) => row.path === marker && row.timestamp != null,
          )
      ) {
        if (failure) throw failure;
        if (Date.now() >= deadline)
          throw new Error("Timed out waiting for watch update");
        await delay(10);
      }
    }
    await update([link], [parent, link], [], markers[0]);
    const [first, last] = linkFirst ? [link, parent] : [parent, link];
    await update([], [], [first], markers[1]);
    await update([], [], [last], markers[2]);
    assert.ok(fs.lstatSync(link).isSymbolicLink());
    const snapshot = watcher.collectTimeInfoEntries();
    assert.ok(
      !snapshot.directoryTimestamps.entries.some((row) => row.path === link),
    );
    const rows = snapshot.fileTimestamps.entries.filter(
      (row) => row.path === link,
    );
    assert.equal(rows.length, 1);
    return {
      timestamp: rows[0].timestamp ?? null,
      existenceOnly: rows[0].existenceOnly,
    };
  } finally {
    await watcher.close();
    fs.rmSync(root, { recursive: true, force: true });
  }
}

if (process.argv[2] === "--one") {
  console.log(
    JSON.stringify(
      await observe(process.argv[3], process.argv[4] === "link-first"),
    ),
  );
} else {
  const [base, head] = process.argv.slice(2);
  assert.ok(base && head, "usage: node verify.mjs BASE.node HEAD.node");
  const run = (binding, order) =>
    JSON.parse(
      execFileSync(
        process.execPath,
        [fileURLToPath(import.meta.url), "--one", binding, order],
        { encoding: "utf8", timeout: 30000 },
      ),
    );
  const result = {};
  for (const [label, binding] of [
    ["base", base],
    ["head", head],
  ]) {
    result[label] = {
      linkFirst: run(binding, "link-first"),
      parentFirst: run(binding, "parent-first"),
    };
  }
  console.log(JSON.stringify(result));
  const expected = { timestamp: seconds * 1000, existenceOnly: false };
  assert.deepEqual(result.base, { linkFirst: expected, parentFirst: expected });
  assert.deepEqual(result.head, {
    linkFirst: { timestamp: null, existenceOnly: true },
    parentFirst: expected,
  });
}
