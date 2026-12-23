import assert from "node:assert/strict";
import fs from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { execFileSync } from "node:child_process";

const require = createRequire(import.meta.url);
const revisions = ["1c850d5af338b963cb3a8fcec53093f207f4920d", "f7cc5cc62f6914bf6607fbcc312f09549de54301"];
const paths = process.argv.slice(2);
assert.equal(paths.length, 2, "node verify.mjs <base worktree> <head worktree>");
for (const [i, path] of paths.entries()) {
  assert.equal(execFileSync("git", ["rev-parse", "HEAD"], { cwd: path, encoding: "utf8" }).trim(), revisions[i]);
  const { NativeWatcher } = require(resolve(path, "crates/node_binding/binding.js"));
  await run(NativeWatcher, i === 1);
}

async function run(NativeWatcher, head) {
  for (const depth of [8, 12, 16]) {
    const root = fs.realpathSync(fs.mkdtempSync(join(tmpdir(), "unique-links-")));
    const watcher = new NativeWatcher({ followSymlinks: true, aggregateTimeout: 40 });
    try {
      let dir = root;
      for (let i = 0; i < depth; i++) {
        fs.mkdirSync(join(dir, "d"));
        if (i + 1 < depth) fs.symlinkSync("d/d", join(dir, "shortcut"));
        dir = join(dir, "d");
      }
      fs.writeFileSync(join(dir, "leaf.js"), "initial");
      watcher.watch([[], []], [[root], []], [[], []], BigInt(Date.now()), err => assert.ifError(err), () => {});
      await sleep(600);
      const snapshot = watcher.collectTimeInfoEntries();
      const dirs = snapshot.directoryTimestamps.entries.length;
      const names = snapshot.fileTimestamps.entries.map(e => e.path).filter(p => p.endsWith("/leaf.js"));
      assert(names.includes(join(dir, "leaf.js")));
      assert.equal(new Set(names).size, names.length);
      console.log({ head, depth, dirs, leafPaths: names.length });
      assert.equal(dirs, head ? { 8: 88, 12: 609, 16: 4180 }[depth] : depth + 1);
      assert.equal(names.length, head ? { 8: 34, 12: 233, 16: 1597 }[depth] : 1);
    } finally {
      await watcher.close();
      fs.rmSync(root, { recursive: true });
    }
  }
}
