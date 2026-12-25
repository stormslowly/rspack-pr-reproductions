import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join, relative, resolve } from "node:path";

const [baseWorktree, headWorktree] = process.argv.slice(2);
assert(
  baseWorktree && headWorktree,
  "Usage: node verify.mjs <BASE_WORKTREE> <HEAD_WORKTREE>",
);

const require = createRequire(import.meta.url);
const loadBinding = (worktree) =>
  require(resolve(worktree, "crates/node_binding/binding.js"));
const gitHead = (worktree) =>
  execFileSync("git", ["rev-parse", "HEAD"], {
    cwd: worktree,
    encoding: "utf8",
  }).trim();

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const PAST = new Date(Date.now() - 20_000);
const writePast = (p, content) => {
  fs.writeFileSync(p, content);
  fs.utimesSync(p, PAST, PAST);
};

async function runParentChildChain(binding, label, mode) {
  const root = fs.realpathSync(
    fs.mkdtempSync(join(tmpdir(), `repro-17832-297-${label}-${mode}-`)),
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
    const parent = join(root, "parent");
    const child = join(parent, "a");
    fs.mkdirSync(shared);
    fs.mkdirSync(child, { recursive: true });
    const sharedFile = join(shared, "mod.js");
    writePast(sharedFile, "v0");

    const parentLink = join(parent, "link");
    const childLink = join(child, "link");
    if (mode !== "runtime-links") {
      fs.symlinkSync(shared, parentLink);
      fs.symlinkSync(shared, childLink);
    }

    if (mode === "child-then-parent") {
      watcher.watch([[], []], [[child], []], [[], []], BigInt(Date.now()), onAgg, onRaw);
      await sleep(250);
      watcher.watch([[], []], [[parent], []], [[], []], BigInt(Date.now()), onAgg, onRaw);
      await sleep(250);
    } else if (mode === "parent-then-child") {
      watcher.watch([[], []], [[parent], []], [[], []], BigInt(Date.now()), onAgg, onRaw);
      await sleep(250);
      watcher.watch([[], []], [[child], []], [[], []], BigInt(Date.now()), onAgg, onRaw);
      await sleep(250);
    } else if (mode === "runtime-links") {
      watcher.watch([[], []], [[parent, child], []], [[], []], BigInt(Date.now()), onAgg, onRaw);
      await sleep(250);
      fs.symlinkSync(shared, parentLink);
      await sleep(250);
      fs.symlinkSync(shared, childLink);
      await sleep(250);
    }

    watcher.getAggregated();
    aggregated.length = 0;
    raw.length = 0;

    fs.writeFileSync(sharedFile, "v1");
    await sleep(300);

    const ti = watcher.collectTimeInfoEntries();
    const hasParentFile = ti.fileTimestamps.entries.some(
      (e) => e.path === join(parentLink, "mod.js"),
    );
    const hasChildFile = ti.fileTimestamps.entries.some(
      (e) => e.path === join(childLink, "mod.js"),
    );
    const relAgg = [...new Set(aggregated.map((p) => relative(root, p)))].sort();
    console.log(
      `${label} [${mode}]: agg=${JSON.stringify(relAgg)} raw=${JSON.stringify(raw)} hasParentFile=${hasParentFile} hasChildFile=${hasChildFile}`,
    );
    return { agg: relAgg, raw: [...raw], hasParentFile, hasChildFile };
  } finally {
    await watcher.close();
    fs.rmSync(root, { recursive: true, force: true });
  }
}

async function runSiblingWaiterPromotion(binding, label) {
  const root = fs.realpathSync(
    fs.mkdtempSync(join(tmpdir(), `repro-17832-297-sibling-${label}-`)),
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
    const parent = join(root, "parent");
    const a = join(parent, "a");
    const b = join(parent, "b");
    fs.mkdirSync(shared);
    fs.mkdirSync(a, { recursive: true });
    fs.mkdirSync(b, { recursive: true });
    const sharedFile = join(shared, "mod.js");
    writePast(sharedFile, "v0");

    const linkA = join(a, "link");
    const linkB = join(b, "link");
    fs.symlinkSync(shared, linkA);
    fs.symlinkSync(shared, linkB);

    watcher.watch([[], []], [[parent], []], [[], []], BigInt(Date.now()), onAgg, onRaw);
    await sleep(250);

    const dirsBefore = new Set(
      watcher.collectTimeInfoEntries().directoryTimestamps.entries.map((e) => e.path),
    );
    const waiterChild = dirsBefore.has(linkA) ? b : a;
    const waiterRel = relative(root, waiterChild);

    watcher.watch([[], []], [[waiterChild], []], [[], []], BigInt(Date.now()), onAgg, onRaw);
    await sleep(250);

    watcher.getAggregated();
    aggregated.length = 0;
    raw.length = 0;

    fs.writeFileSync(sharedFile, "v1");
    await sleep(300);

    const ti = watcher.collectTimeInfoEntries();
    const hasWaiterFile = ti.fileTimestamps.entries.some(
      (e) => e.path === join(waiterChild, "link", "mod.js"),
    );
    const relAgg = [...new Set(aggregated.map((p) => relative(root, p)))].sort();
    console.log(
      `${label} [parent->parent+${waiterRel}]: agg=${JSON.stringify(relAgg)} raw=${JSON.stringify(raw)} hasWaiterFile=${hasWaiterFile}`,
    );
    return { agg: relAgg, raw: [...raw], hasWaiterFile, waiterRel };
  } finally {
    await watcher.close();
    fs.rmSync(root, { recursive: true, force: true });
  }
}

console.log(`BASE=${gitHead(baseWorktree)}`);
console.log(`HEAD=${gitHead(headWorktree)}`);

const base = loadBinding(baseWorktree);
const head = loadBinding(headWorktree);

await runParentChildChain(base, "BASE", "child-then-parent");
await runParentChildChain(base, "BASE", "parent-then-child");

const headControl = await runParentChildChain(head, "HEAD", "child-then-parent");
const headParentFirst = await runParentChildChain(head, "HEAD", "parent-then-child");
const headRuntime = await runParentChildChain(head, "HEAD", "runtime-links");
const headSibling = await runSiblingWaiterPromotion(head, "HEAD");

assert.deepEqual(
  headControl.agg,
  ["parent", "parent/a"],
  "control: [child] -> [parent, child] notifies both parent and child",
);
assert.equal(headControl.hasChildFile, true);

assert.deepEqual(
  headParentFirst.agg,
  ["parent"],
  "BUG: [parent] -> [parent, child] drops notifications for explicitly watched child context",
);
assert.equal(headParentFirst.hasChildFile, false);

assert.deepEqual(
  headRuntime.agg,
  ["parent"],
  "BUG: creating parent/link before parent/a/link under [parent, parent/a] drops notifications for child context",
);
assert.equal(headRuntime.hasChildFile, false);

assert.deepEqual(
  headSibling.agg,
  ["parent"],
  "BUG: [parent] -> [parent, waiterChild] drops notifications for explicitly watched waiterChild context",
);
assert.equal(headSibling.hasWaiterFile, false);

console.log(
  "VERIFIED: single-chain child context loses SymlinkScope priority and drops target notifications on HEAD",
);
