import assert from "node:assert/strict";
import fs from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const [baseWorktree, headWorktree] = process.argv.slice(2);
assert(baseWorktree && headWorktree, "Usage: node verify.mjs <BASE_WORKTREE> <HEAD_WORKTREE>");

const require = createRequire(import.meta.url);
const loadBinding = (worktree) =>
  require(resolve(worktree, "crates/node_binding/binding.js"));

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const touchPast = (p, content) => {
  fs.writeFileSync(p, content);
  const past = new Date(Date.now() - 5000);
  fs.utimesSync(p, past, past);
};

async function runCase(binding, label, createBeforeWatch) {
  const root = fs.realpathSync(fs.mkdtempSync(join(tmpdir(), `repro-17832-c3-${label}-`)));
  const watcher = new binding.NativeWatcher({ followSymlinks: true, aggregateTimeout: 50 });
  const aggregated = [];
  const raw = [];
  try {
    const ctx = join(root, "ctx");
    const outside = join(root, "outside");
    fs.mkdirSync(ctx, { recursive: true });
    fs.mkdirSync(outside, { recursive: true });
    const deep = join(outside, "deep.js");
    touchPast(deep, "v0");
    const linked = join(ctx, "linked");

    if (createBeforeWatch) {
      fs.symlinkSync(outside, linked);
    }

    watcher.watch(
      [[], []],
      [[ctx], []],
      [[], []],
      BigInt(Date.now()),
      (_err, res) => {
        if (res?.changedFiles) aggregated.push(...res.changedFiles);
      },
      (ev) => {
        if (ev?.path) raw.push(ev.path);
      },
    );
    await sleep(400);

    if (!createBeforeWatch) {
      fs.symlinkSync(outside, linked);
      await sleep(400);
    }

    aggregated.length = 0;
    raw.length = 0;
    fs.writeFileSync(deep, "v1");
    await sleep(500);

    const snap = watcher.collectTimeInfoEntries();
    const dirs = new Set(snap.directoryTimestamps.entries.map((e) => e.path));
    const files = new Set(snap.fileTimestamps.entries.map((e) => e.path));
    const linkedDir = dirs.has(linked);
    const projectedFile = files.has(join(linked, "deep.js"));
    const notified = aggregated.includes(ctx) && raw.includes(join(linked, "deep.js"));
    console.log(
      `${label} [beforeWatch=${createBeforeWatch}]: linkedDir=${linkedDir} projectedFile=${projectedFile} notified=${notified}`,
    );
    return { linkedDir, projectedFile, notified };
  } finally {
    await watcher.close();
    fs.rmSync(root, { recursive: true, force: true });
  }
}

const baseBinding = loadBinding(baseWorktree);
const headBinding = loadBinding(headWorktree);

const basePre = await runCase(baseBinding, "BASE", true);
const headPre = await runCase(headBinding, "HEAD", true);
const headLive = await runCase(headBinding, "HEAD", false);

assert.equal(basePre.linkedDir, false);
assert.equal(headPre.linkedDir, true);
assert.equal(headPre.projectedFile, true);
assert.equal(headPre.notified, true);
assert.equal(headLive.linkedDir, false, "BUG: live-created directory symlink is not followed");
assert.equal(headLive.projectedFile, false, "BUG: live-created directory symlink files not projected");
assert.equal(headLive.notified, false, "BUG: edits inside live-created directory symlink produce no events");
console.log("VERIFIED: directory symlink created after initial watch() is never followed on HEAD");
