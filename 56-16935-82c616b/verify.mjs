import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";

async function observe(binding, order) {
  const { NativeWatcher } = createRequire(import.meta.url)(
    fs.realpathSync(binding),
  );
  const root = fs.mkdtempSync(
    path.join(os.tmpdir(), "rspack-symlink-unsubscribe-"),
  );
  const parent = path.join(root, "assets");
  const target = path.join(root, "shared");
  const link = path.join(parent, "link");
  const markers = [0, 1, 2].map((index) => path.join(root, "marker-" + index));
  const mtime = 1600000000;
  const watcher = new NativeWatcher({
    followSymlinks: false,
    aggregateTimeout: 25,
  });
  let failure;
  async function update(fileAdds, dirAdds, dirRemovals, marker) {
    watcher.watch(
      [fileAdds, []],
      [dirAdds, dirRemovals],
      [[marker], []],
      BigInt(Date.now()),
      (error) => {
        if (error) failure = error;
      },
      () => {},
    );
    // Each marker is outside the watched contexts and is registered for the
    // first time in this cycle. Its backfill follows the context scan.
    const deadline = Date.now() + 10000;
    while (Date.now() < deadline) {
      if (failure) throw failure;
      const files = watcher.collectTimeInfoEntries().fileTimestamps;
      if (
        files.entries.some(
          (row) => row.path === marker && row.timestamp != null,
        )
      )
        return;
      await delay(10);
    }
    throw new Error("Watch update did not finish");
  }
  try {
    fs.mkdirSync(parent);
    fs.mkdirSync(target);
    fs.symlinkSync(target, link, "dir");
    fs.utimesSync(target, mtime, mtime);
    fs.lutimesSync(link, mtime, mtime);
    fs.utimesSync(parent, mtime, mtime);
    for (const marker of markers) {
      fs.writeFileSync(marker, "");
      fs.utimesSync(marker, mtime, mtime);
    }
    await delay(2100);
    await update([link], [parent, link], [], markers[0]);
    const removals = order === "link-first" ? [link, parent] : [parent, link];
    await update([], [], [removals[0]], markers[1]);
    await update([], [], [removals[1]], markers[2]);
    const snapshot = watcher.collectTimeInfoEntries();
    assert.ok(fs.lstatSync(link).isSymbolicLink());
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
  console.log(JSON.stringify(await observe(process.argv[3], process.argv[4])));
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
  const result = {
    base: {
      linkFirst: run(base, "link-first"),
      parentFirst: run(base, "parent-first"),
    },
    head: {
      linkFirst: run(head, "link-first"),
      parentFirst: run(head, "parent-first"),
    },
  };
  console.log(JSON.stringify(result));
  const timestamped = { timestamp: 1600000000000, existenceOnly: false };
  assert.deepEqual(result.base, {
    linkFirst: timestamped,
    parentFirst: timestamped,
  });
  assert.deepEqual(result.head, {
    linkFirst: { timestamp: null, existenceOnly: true },
    parentFirst: timestamped,
  });
}
