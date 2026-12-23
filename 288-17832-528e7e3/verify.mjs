import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const [baseWorktree, headWorktree] = process.argv.slice(2);
assert(baseWorktree && headWorktree, "Usage: node verify.mjs <BASE_WORKTREE> <HEAD_WORKTREE>");

const require = createRequire(import.meta.url);
const loadBinding = (worktree) =>
  require(resolve(worktree, "crates/node_binding/binding.js"));
const gitHead = (worktree) =>
  execFileSync("git", ["rev-parse", "HEAD"], { cwd: worktree, encoding: "utf8" }).trim();

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const touchPast = (p, content) => {
  fs.writeFileSync(p, content);
  const past = new Date(Date.now() - 10_000);
  fs.utimesSync(p, past, past);
};

async function runCase(binding, label, replaceWithRealDir) {
  const root = fs.realpathSync(
    fs.mkdtempSync(join(tmpdir(), `repro-17832-288-${label}-${replaceWithRealDir}-`)),
  );
  const watcher = new binding.NativeWatcher({ followSymlinks: true, aggregateTimeout: 50 });
  const aggregated = [];
  const raw = [];
  try {
    const ctx = join(root, "ctx");
    const ctxOld = join(root, "ctx_old");
    const ctxNew = join(root, "ctx_new");
    const outside1 = join(root, "outside1");
    const outside2 = join(root, "outside2");
    fs.mkdirSync(ctx, { recursive: true });
    fs.mkdirSync(ctxNew, { recursive: true });
    fs.mkdirSync(outside1, { recursive: true });
    fs.mkdirSync(outside2, { recursive: true });

    const oldFile = join(outside1, "old.js");
    const newOutsideFile = join(outside2, "new.js");
    touchPast(oldFile, "old0");
    touchPast(newOutsideFile, "new0");

    const linked = join(ctx, "linked");
    fs.symlinkSync(outside1, linked);

    const stagedLinked = join(ctxNew, "linked");
    if (replaceWithRealDir) {
      fs.mkdirSync(stagedLinked, { recursive: true });
      touchPast(join(stagedLinked, "new.js"), "real0");
    } else {
      fs.symlinkSync(outside2, stagedLinked);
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

    // Replace ctx in-place with ctx_new so ctx rescans incrementally without
    // an explicit unlink event on ctx/linked.
    fs.renameSync(ctx, ctxOld);
    fs.renameSync(ctxNew, ctx);
    await sleep(500);

    const snap = watcher.collectTimeInfoEntries();
    const files = new Set(snap.fileTimestamps.entries.map((e) => e.path));
    const hasOld = files.has(join(linked, "old.js"));
    const hasNew = files.has(join(linked, "new.js"));

    aggregated.length = 0;
    raw.length = 0;
    const targetNewFile = replaceWithRealDir ? join(linked, "new.js") : newOutsideFile;
    fs.writeFileSync(targetNewFile, "v1-new");
    await sleep(400);
    const notifiedNew = aggregated.includes(ctx) && raw.includes(join(linked, "new.js"));

    aggregated.length = 0;
    raw.length = 0;
    fs.writeFileSync(oldFile, "v1-old-phantom");
    await sleep(400);
    const phantomOld = aggregated.includes(ctx) || raw.includes(join(linked, "old.js"));

    console.log(
      `${label} [replaceWithRealDir=${replaceWithRealDir}]: hasOld=${hasOld} hasNew=${hasNew} notifiedNew=${notifiedNew} phantomOld=${phantomOld}`,
    );
    return { hasOld, hasNew, notifiedNew, phantomOld };
  } finally {
    await watcher.close();
    fs.rmSync(root, { recursive: true, force: true });
  }
}

console.log(`BASE=${gitHead(baseWorktree)}`);
console.log(`HEAD=${gitHead(headWorktree)}`);

const baseBinding = loadBinding(baseWorktree);
const headBinding = loadBinding(headWorktree);

const baseReal = await runCase(baseBinding, "BASE", true);
const headSymlinkControl = await runCase(headBinding, "HEAD", false);
const headRealBug = await runCase(headBinding, "HEAD", true);

assert.deepEqual(baseReal, {
  hasOld: false,
  hasNew: true,
  notifiedNew: true,
  phantomOld: false,
});
assert.deepEqual(headSymlinkControl, {
  hasOld: false,
  hasNew: true,
  notifiedNew: true,
  phantomOld: false,
});
assert.deepEqual(
  headRealBug,
  {
    hasOld: true,
    hasNew: false,
    notifiedNew: false,
    phantomOld: true,
  },
  "BUG: replacing followed dir symlink with real dir keeps stale DirNode watching old symlink target",
);
console.log(
  "VERIFIED: replacing followed directory symlink with real directory leaves DirNode stuck on old target on HEAD",
);
