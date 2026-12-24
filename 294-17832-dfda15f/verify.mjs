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

async function runCase(binding, label, mode) {
  const root = fs.realpathSync(
    fs.mkdtempSync(join(tmpdir(), `repro-17832-294-${label}-${mode}-`)),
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

    if (mode === "rewatch-pinned") {
      watcher.watch([[keep], []], [[ctx], []], [[], []], BigInt(Date.now()), onAgg, onRaw);
      await sleep(300);
      watcher.watch([[], []], [[], [ctx]], [[], []], BigInt(Date.now()), onAgg, onRaw);
      await sleep(250);
    } else if (mode === "file-then-dir") {
      watcher.watch([[keep], []], [[], []], [[], []], BigInt(Date.now()), onAgg, onRaw);
      await sleep(300);
    }

    aggregated.length = 0;
    raw.length = 0;
    watcher.watch([[], []], [[ctx], []], [[], []], BigInt(Date.now()), onAgg, onRaw);
    await sleep(450);

    const relAgg = aggregated.map((p) => relative(root, p));
    console.log(
      `${label} [mode=${mode}]: agg=${JSON.stringify(relAgg)} raw=${JSON.stringify(raw)}`,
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

const baseRewatch = await runCase(baseBinding, "BASE", "rewatch-pinned");
const headRewatch = await runCase(headBinding, "HEAD", "rewatch-pinned");
const baseUpgrade = await runCase(baseBinding, "BASE", "file-then-dir");
const headUpgrade = await runCase(headBinding, "HEAD", "file-then-dir");

assert.deepEqual(headRewatch, { agg: [], raw: [] });
assert.equal(baseUpgrade.raw.includes("change:ctx/linked/old.js"), false);
assert.equal(
  headUpgrade.raw.includes("change:ctx/linked/old.js"),
  true,
  "BUG: upgrading a file-watched directory to a watched context directory emits spurious raw change events for untouched files inside followed symlink targets",
);
console.log(
  "VERIFIED: upgrading a file-watched directory to a context watch emits spurious raw changes for untouched symlink target files on HEAD",
);
