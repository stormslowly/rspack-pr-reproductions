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

async function runHandoverScenario(binding, label, mode, replaceIdx) {
  const root = fs.realpathSync(fs.mkdtempSync(join(tmpdir(), `repro-17832-c2-${label}-`)));
  const watcher = new binding.NativeWatcher({ followSymlinks: true, aggregateTimeout: 50 });
  const aggregated = [];
  const raw = [];
  try {
    const mount = join(root, "mount");
    const shared = join(root, "shared");
    fs.mkdirSync(mount, { recursive: true });
    fs.mkdirSync(shared, { recursive: true });
    const modFile = join(shared, "mod.js");
    touchPast(modFile, "v0");

    const links = [join(mount, "link1"), join(mount, "link2"), join(mount, "link3")];
    for (const l of links) fs.symlinkSync(shared, l);

    watcher.watch(
      [[], []],
      [[mount], []],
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

    const snap0 = watcher.collectTimeInfoEntries();
    const dirs0 = new Set(snap0.directoryTimestamps.entries.map((e) => e.path));
    const owner = links.find((l) => dirs0.has(l));
    if (!owner) {
      console.log(`${label} [${mode}:${replaceIdx}]: no owner (dir symlinks not followed)`);
      return { followed: false };
    }
    const waiters = links.filter((l) => l !== owner);
    const victim = waiters[replaceIdx];
    const survivor = waiters[1 - replaceIdx];

    if (mode === "unlink-waiter") {
      // Control: unlinking the waiter triggers set_missing -> ForgetWaitingSymlink
      fs.unlinkSync(victim);
    } else {
      // Trigger: atomic rename replaces the waiting symlink with a regular file without set_missing
      const tmpFile = join(root, "replacement.js");
      fs.writeFileSync(tmpFile, "plain file");
      fs.renameSync(tmpFile, victim);
    }
    await sleep(400);

    // Remove the current owner symlink so SymlinkScope must hand over to the surviving waiter
    fs.unlinkSync(owner);
    await sleep(400);

    aggregated.length = 0;
    raw.length = 0;
    fs.writeFileSync(modFile, "v1");
    await sleep(500);

    const snap1 = watcher.collectTimeInfoEntries();
    const dirs1 = new Set(snap1.directoryTimestamps.entries.map((e) => e.path));
    const files1 = new Set(snap1.fileTimestamps.entries.map((e) => e.path));
    const survivorOwned = dirs1.has(survivor);
    const survivorFileTracked = files1.has(join(survivor, "mod.js"));
    const notified = aggregated.includes(mount) && raw.includes(join(survivor, "mod.js"));
    console.log(
      `${label} [${mode}:${replaceIdx}] owner=${owner.slice(-5)} victim=${victim.slice(-5)} survivor=${survivor.slice(-5)} -> survivorOwned=${survivorOwned} survivorFileTracked=${survivorFileTracked} notified=${notified}`,
    );
    return { followed: true, survivorOwned, survivorFileTracked, notified };
  } finally {
    await watcher.close();
    fs.rmSync(root, { recursive: true, force: true });
  }
}

const baseBinding = loadBinding(baseWorktree);
const headBinding = loadBinding(headWorktree);

const baseRes = await runHandoverScenario(baseBinding, "BASE", "atomic-replace", 0);
assert.equal(baseRes.followed, false, "base does not follow directory symlinks");

// Control on HEAD: unlinking either waiter properly forgets it and hands over to survivor
const ctrl0 = await runHandoverScenario(headBinding, "HEAD", "unlink-waiter", 0);
const ctrl1 = await runHandoverScenario(headBinding, "HEAD", "unlink-waiter", 1);
assert.equal(ctrl0.survivorOwned, true);
assert.equal(ctrl0.notified, true);
assert.equal(ctrl1.survivorOwned, true);
assert.equal(ctrl1.notified, true);

// Trigger on HEAD: atomically replacing whichever waiter sits at waiting[0] strands the survivor
const bug0 = await runHandoverScenario(headBinding, "HEAD", "atomic-replace", 0);
const bug1 = await runHandoverScenario(headBinding, "HEAD", "atomic-replace", 1);
const stranded = [bug0, bug1].filter((r) => !r.survivorOwned && !r.survivorFileTracked && !r.notified);
assert.equal(
  stranded.length,
  1,
  `BUG: expected the waiting[0] atomic replacement to strand the surviving waiter, got ${JSON.stringify([bug0, bug1])}`,
);
console.log("VERIFIED: atomically replacing waiting[0] with a file permanently strands remaining waiters on HEAD");
