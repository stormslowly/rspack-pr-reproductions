import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join, relative, resolve } from "node:path";

const [baseWorktree, headWorktree] = process.argv.slice(2);
assert(baseWorktree && headWorktree, "Usage: node verify.mjs <BASE_WORKTREE> <HEAD_WORKTREE>");

const require = createRequire(import.meta.url);
const loadBinding = (worktree) =>
  require(resolve(worktree, "crates/node_binding/binding.js"));
const gitHead = (worktree) =>
  execFileSync("git", ["rev-parse", "HEAD"], { cwd: worktree, encoding: "utf8" }).trim();

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const PAST = new Date(Date.now() - 20_000);
const writePast = (p, content) => {
  fs.writeFileSync(p, content);
  fs.utimesSync(p, PAST, PAST);
};
const mkdirPast = (p) => {
  fs.mkdirSync(p, { recursive: true });
  fs.utimesSync(p, PAST, PAST);
};

async function runPollRetarget(binding, label, role) {
  const root = fs.realpathSync(
    fs.mkdtempSync(join(tmpdir(), `repro-17832-293-poll-${label}-${role}-`)),
  );
  const watcher = new binding.NativeWatcher({
    followSymlinks: true,
    aggregateTimeout: 50,
    pollInterval: 50,
  });
  const aggregated = [];
  const raw = [];
  const onAgg = (_err, res) => {
    if (res?.changedFiles) aggregated.push(...res.changedFiles);
  };
  const onRaw = (ev) => {
    if (ev?.path) raw.push(`${ev.kind}:${relative(root, ev.path)}`);
  };
  try {
    const shared = join(root, "shared");
    const other = join(root, "other");
    const ctx = join(root, "ctx");
    fs.mkdirSync(shared);
    fs.mkdirSync(other);
    fs.mkdirSync(ctx);
    writePast(join(shared, "mod.js"), "v0");
    writePast(join(other, "deep.js"), "d0");
    fs.utimesSync(other, PAST, PAST);

    const link1 = join(ctx, "link1");
    const link2 = join(ctx, "link2");
    fs.symlinkSync(shared, link1);
    fs.symlinkSync(shared, link2);

    watcher.watch([[], []], [[ctx], []], [[], []], BigInt(Date.now()), onAgg, onRaw);
    await sleep(300);

    const dirsBefore = new Set(
      watcher.collectTimeInfoEntries().directoryTimestamps.entries.map((e) => e.path),
    );
    const owner = dirsBefore.has(link1) ? link1 : link2;
    const waiter = owner === link1 ? link2 : link1;
    const target = role === "owner" ? owner : waiter;
    const targetRel = relative(root, target);

    aggregated.length = 0;
    raw.length = 0;

    const tmp = join(root, "tmp_link");
    fs.symlinkSync(other, tmp);
    fs.renameSync(tmp, target);
    await sleep(400);

    const ti = watcher.collectTimeInfoEntries();
    const hasDeep = ti.fileTimestamps.entries.some((e) => e.path === join(target, "deep.js"));
    const hasDir = ti.directoryTimestamps.entries.some((e) => e.path === target);
    const relAgg = aggregated.map((p) => relative(root, p));
    console.log(
      `${label} [poll retarget ${role}=${targetRel}]: agg=${JSON.stringify(relAgg)} raw=${JSON.stringify(raw)} hasDeep=${hasDeep} hasDir=${hasDir}`,
    );
    return { agg: relAgg, raw: [...raw], hasDeep, hasDir, targetRel };
  } finally {
    await watcher.close();
    fs.rmSync(root, { recursive: true, force: true });
  }
}

async function runNativeSwap(binding, label, role) {
  const root = fs.realpathSync(
    fs.mkdtempSync(join(tmpdir(), `repro-17832-293-swap-${label}-${role}-`)),
  );
  const watcher = new binding.NativeWatcher({
    followSymlinks: true,
    aggregateTimeout: 50,
  });
  const aggregated = [];
  const raw = [];
  const onAgg = (_err, res) => {
    if (res?.changedFiles) aggregated.push(...res.changedFiles);
  };
  const onRaw = (ev) => {
    if (ev?.path) raw.push(`${ev.kind}:${relative(root, ev.path)}`);
  };
  try {
    const shared = join(root, "shared");
    const ctx = join(root, "ctx");
    const ctxOld = join(root, "ctx_old");
    const ctxNew = join(root, "ctx_new");
    fs.mkdirSync(shared);
    fs.mkdirSync(ctx);
    fs.mkdirSync(ctxNew);
    writePast(join(shared, "mod.js"), "v0");

    const link1 = join(ctx, "link1");
    const link2 = join(ctx, "link2");
    fs.symlinkSync(shared, link1);
    fs.symlinkSync(shared, link2);

    watcher.watch([[], []], [[ctx], []], [[], []], BigInt(Date.now()), onAgg, onRaw);
    await sleep(300);

    const dirsBefore = new Set(
      watcher.collectTimeInfoEntries().directoryTimestamps.entries.map((e) => e.path),
    );
    const ownerName = dirsBefore.has(link1) ? "link1" : "link2";
    const waiterName = ownerName === "link1" ? "link2" : "link1";
    const replacedName = role === "owner" ? ownerName : waiterName;
    const keptName = role === "owner" ? waiterName : ownerName;

    fs.symlinkSync(shared, join(ctxNew, keptName));
    const newRealDir = join(ctxNew, replacedName);
    mkdirPast(newRealDir);
    writePast(join(newRealDir, "new.js"), "n0");
    fs.utimesSync(newRealDir, PAST, PAST);

    aggregated.length = 0;
    raw.length = 0;

    fs.renameSync(ctx, ctxOld);
    fs.renameSync(ctxNew, ctx);
    await sleep(400);

    const ti = watcher.collectTimeInfoEntries();
    const replacedPath = join(ctx, replacedName);
    const hasNew = ti.fileTimestamps.entries.some((e) => e.path === join(replacedPath, "new.js"));
    const hasDir = ti.directoryTimestamps.entries.some((e) => e.path === replacedPath);
    const relAgg = aggregated.map((p) => relative(root, p));
    console.log(
      `${label} [native swap ${role}=ctx/${replacedName}]: agg=${JSON.stringify(relAgg)} raw=${JSON.stringify(raw)} hasNew=${hasNew} hasDir=${hasDir}`,
    );
    return { agg: relAgg, raw: [...raw], hasNew, hasDir, replacedName };
  } finally {
    await watcher.close();
    fs.rmSync(root, { recursive: true, force: true });
  }
}

console.log(`BASE=${gitHead(baseWorktree)}`);
console.log(`HEAD=${gitHead(headWorktree)}`);

const headBinding = loadBinding(headWorktree);

const pollOwner = await runPollRetarget(headBinding, "HEAD", "owner");
const pollWaiter = await runPollRetarget(headBinding, "HEAD", "waiter");
const swapOwner = await runNativeSwap(headBinding, "HEAD", "owner");
const swapWaiter = await runNativeSwap(headBinding, "HEAD", "waiter");

assert.equal(pollOwner.hasDeep, true);
assert.equal(pollOwner.agg.includes("ctx"), true);
assert.equal(pollOwner.raw.includes(`change:${pollOwner.targetRel}/deep.js`), true);

assert.equal(pollWaiter.hasDeep, true);
assert.equal(pollWaiter.hasDir, true);
assert.deepEqual(
  pollWaiter.agg,
  [],
  "BUG: polling retarget of waiting SymlinkScope symlink emits zero aggregated events",
);
assert.deepEqual(
  pollWaiter.raw,
  [],
  "BUG: polling retarget of waiting SymlinkScope symlink emits zero raw events",
);

assert.equal(swapOwner.hasNew, true);
assert.equal(swapOwner.agg.includes("ctx"), true);
assert.equal(swapOwner.raw.includes(`change:ctx/${swapOwner.replacedName}/new.js`), true);

assert.equal(swapWaiter.hasNew, true);
assert.equal(swapWaiter.hasDir, true);
assert.deepEqual(
  swapWaiter.agg,
  [],
  "BUG: native directory swap replacing waiting SymlinkScope symlink with a real dir emits zero aggregated events",
);
assert.deepEqual(
  swapWaiter.raw,
  [],
  "BUG: native directory swap replacing waiting SymlinkScope symlink with a real dir emits zero raw events",
);

console.log(
  "VERIFIED: retargeting or replacing a waiting SymlinkScope directory symlink silently drops all notifications on HEAD",
);
