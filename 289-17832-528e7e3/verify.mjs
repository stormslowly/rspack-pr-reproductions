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
const touchPast = (p, content) => {
  fs.writeFileSync(p, content);
  const past = new Date(Date.now() - 10_000);
  fs.utimesSync(p, past, past);
};

async function runCase(binding, label, pinFile) {
  const root = fs.realpathSync(
    fs.mkdtempSync(join(tmpdir(), `repro-17832-289-${label}-${pinFile}-`)),
  );
  const watcher = new binding.NativeWatcher({ followSymlinks: true, aggregateTimeout: 50 });
  const aggregated = [];
  const raw = [];
  const onAgg = (_err, res) => {
    if (res?.changedFiles) aggregated.push(...res.changedFiles);
  };
  const onRaw = (ev) => {
    if (ev?.path) raw.push(`${ev.kind}:${relative(root, ev.path)}`);
  };
  try {
    const ctx = join(root, "ctx");
    const outside = join(root, "outside");
    fs.mkdirSync(ctx, { recursive: true });
    fs.mkdirSync(outside, { recursive: true });
    const keep = join(ctx, "keep.js");
    const oldFile = join(outside, "old.js");
    touchPast(keep, "k0");
    touchPast(oldFile, "o0");
    const past = new Date(Date.now() - 10_000);
    fs.utimesSync(outside, past, past);
    fs.symlinkSync(outside, join(ctx, "linked"));

    const files = pinFile ? [keep] : [];
    watcher.watch([files, []], [[ctx], []], [[], []], BigInt(Date.now()), onAgg, onRaw);
    await sleep(400);

    // Unwatch directory `ctx`; when pinFile=true, `DirNode(ctx)` stays alive and
    // `stop_descending()` leaves `ctx/linked` in `directories` as `KnownOnly`.
    watcher.watch([[], []], [[], [ctx]], [[], []], BigInt(Date.now()), onAgg, onRaw);
    await sleep(300);

    aggregated.length = 0;
    raw.length = 0;
    // Re-watch `ctx` with current startTime while nothing on disk changed.
    watcher.watch([[], []], [[ctx], []], [[], []], BigInt(Date.now()), onAgg, onRaw);
    await sleep(500);

    const relAgg = aggregated.map((p) => relative(root, p));
    console.log(
      `${label} [pinFile=${pinFile}]: agg=${JSON.stringify(relAgg)} raw=${JSON.stringify(raw)}`,
    );
    return { agg: relAgg, raw: [...raw] };
  } finally {
    await watcher.close();
    fs.rmSync(root, { recursive: true, force: true });
  }
}

console.log(`BASE=${gitHead(baseWorktree)}`);
console.log(`HEAD=${gitHead(headWorktree)}`);

const baseBinding = loadBinding(baseWorktree);
const headBinding = loadBinding(headWorktree);

const baseFresh = await runCase(baseBinding, "BASE", false);
const basePinned = await runCase(baseBinding, "BASE", true);
const headFresh = await runCase(headBinding, "HEAD", false);
const headPinned = await runCase(headBinding, "HEAD", true);

assert.deepEqual(baseFresh, { agg: [], raw: [] });
assert.deepEqual(headFresh, { agg: [], raw: [] });
assert.equal(basePinned.raw.includes("change:ctx/linked/old.js"), false);
assert.equal(
  headPinned.raw.includes("change:ctx/linked/old.js"),
  true,
  "BUG: start_descending() passes real_path=None, amplifying spurious raw change events to untouched files inside followed symlink targets",
);
console.log(
  "VERIFIED: re-watching a file-pinned directory emits spurious raw changes for untouched files inside followed symlink targets on HEAD",
);
