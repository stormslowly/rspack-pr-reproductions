import assert from "node:assert/strict";
import fs from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { performance } from "node:perf_hooks";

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

async function runSiblingDiamond(binding, label) {
  const root = fs.realpathSync(fs.mkdtempSync(join(tmpdir(), `repro-17832-c1-dia-${label}-`)));
  const watcher = new binding.NativeWatcher({ followSymlinks: true, aggregateTimeout: 50 });
  try {
    const ctx = join(root, "ctx");
    const shared = join(root, "shared");
    fs.mkdirSync(join(ctx, "subA"), { recursive: true });
    fs.mkdirSync(join(ctx, "subB"), { recursive: true });
    fs.mkdirSync(shared, { recursive: true });
    touchPast(join(shared, "mod.js"), "v0");

    // Control: two aliases in the same directory
    const same1 = join(ctx, "same1");
    const same2 = join(ctx, "same2");
    const sharedSame = join(root, "shared-same");
    fs.mkdirSync(sharedSame, { recursive: true });
    touchPast(join(sharedSame, "mod.js"), "v0");
    fs.symlinkSync(sharedSame, same1);
    fs.symlinkSync(sharedSame, same2);

    // Trigger: two aliases in sibling subdirectories under the same watched context
    const linkA = join(ctx, "subA/link");
    const linkB = join(ctx, "subB/link");
    fs.symlinkSync(shared, linkA);
    fs.symlinkSync(shared, linkB);

    watcher.watch([[], []], [[ctx], []], [[], []], BigInt(Date.now()), () => {}, () => {});
    await sleep(400);

    const snap = watcher.collectTimeInfoEntries();
    const dirs = new Set(snap.directoryTimestamps.entries.map((e) => e.path));
    const files = new Set(snap.fileTimestamps.entries.map((e) => e.path));
    const sameOwners = [same1, same2].filter((p) => dirs.has(p)).length;
    const siblingOwners = [linkA, linkB].filter((p) => dirs.has(p)).length;
    const siblingFiles = [join(linkA, "mod.js"), join(linkB, "mod.js")].filter((p) =>
      files.has(p),
    ).length;
    console.log(
      `${label} diamond: sameDirOwners=${sameOwners} siblingDirOwners=${siblingOwners} siblingModFiles=${siblingFiles}`,
    );
    return { sameOwners, siblingOwners, siblingFiles };
  } finally {
    await watcher.close();
    fs.rmSync(root, { recursive: true, force: true });
  }
}

async function runWorkspaceDag(binding, label, kValues) {
  const rows = [];
  for (const k of kValues) {
    const root = fs.realpathSync(fs.mkdtempSync(join(tmpdir(), `repro-17832-c1-dag-${label}-`)));
    const watcher = new binding.NativeWatcher({ followSymlinks: true, aggregateTimeout: 50 });
    try {
      const ctx = join(root, "ctx");
      for (let i = 0; i < k; i++) {
        const pkg = join(ctx, `packages/p${i}`);
        fs.mkdirSync(join(pkg, "node_modules"), { recursive: true });
        touchPast(join(pkg, "index.js"), `export default ${i};`);
      }
      for (let i = 0; i < k; i++) {
        for (let j = i + 1; j < k; j++) {
          fs.symlinkSync(
            join(ctx, `packages/p${j}`),
            join(ctx, `packages/p${i}/node_modules/p${j}`),
          );
        }
      }

      watcher.watch([[], []], [[ctx], []], [[], []], BigInt(Date.now()), () => {}, () => {});
      await sleep(800);

      const t0 = performance.now();
      const snap = watcher.collectTimeInfoEntries();
      const elapsedMs = +(performance.now() - t0).toFixed(2);
      const fileCount = snap.fileTimestamps.entries.length;
      const dirCount = snap.directoryTimestamps.entries.length;
      console.log(`${label} workspace k=${k}: dirs=${dirCount} files=${fileCount} collectMs=${elapsedMs}`);
      rows.push({ k, dirCount, fileCount, elapsedMs });
    } finally {
      await watcher.close();
      fs.rmSync(root, { recursive: true, force: true });
    }
  }
  return rows;
}

const baseBinding = loadBinding(baseWorktree);
const headBinding = loadBinding(headWorktree);

const baseDia = await runSiblingDiamond(baseBinding, "BASE");
const headDia = await runSiblingDiamond(headBinding, "HEAD");

assert.equal(baseDia.sameOwners, 0, "base does not follow directory symlinks");
assert.equal(baseDia.siblingOwners, 0, "base does not follow directory symlinks");
assert.equal(headDia.sameOwners, 1, "head deduplicates same-directory aliases to 1 owner");
assert.equal(headDia.siblingOwners, 2, "BUG: head double-claims target across sibling subdirs");
assert.equal(headDia.siblingFiles, 2, "BUG: head projects files under both sibling aliases");

const kValues = [4, 8, 12, 14];
const baseDag = await runWorkspaceDag(baseBinding, "BASE", kValues);
const headDag = await runWorkspaceDag(headBinding, "HEAD", kValues);

const baseK14 = baseDag.at(-1);
const headK14 = headDag.at(-1);
assert(baseK14.dirCount < 100, `expected linear base dir count, got ${baseK14.dirCount}`);
assert(headK14.dirCount >= 32768, `BUG: expected 2^(k+1) explosion on head, got ${headK14.dirCount}`);
console.log("VERIFIED: sibling subdirectories bypass SymlinkScope and trigger O(2^k) time-info blowup on HEAD");
