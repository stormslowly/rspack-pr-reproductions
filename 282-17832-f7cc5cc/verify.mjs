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
  for (const switchRoot of [false, true]) {
    const root = fs.realpathSync(fs.mkdtempSync(join(tmpdir(), "switch-root-")));
    const a = join(root, "a"), b = join(root, "b");
    const watcher = new NativeWatcher({ followSymlinks: true, aggregateTimeout: 40 });
    const raw = [], batches = [];
    const watch = async (add, remove) => {
      watcher.watch([[], []], [add, remove], [[], []], BigInt(Date.now()), (err, result) => {
        assert.ifError(err);
        batches.push(...result.changedFiles);
      }, event => raw.push(event.path));
      await sleep(500);
    };
    try {
      for (const dir of [a, b]) {
        fs.mkdirSync(dir);
        fs.writeFileSync(join(dir, "file.js"), "initial");
      }
      fs.symlinkSync(b, join(a, "toB"));
      fs.symlinkSync(a, join(b, "toA"));
      if (switchRoot) {
        await watch([a], []);
        const first = watcher.collectTimeInfoEntries().fileTimestamps.entries;
        assert.equal(first.some(e => e.path === join(a, "toB/file.js")), head);
      }
      await watch([b], switchRoot ? [a] : []);
      const files = watcher.collectTimeInfoEntries().fileTimestamps.entries.map(e => e.path);
      const edit = async (real, logical) => {
        raw.length = batches.length = 0;
        fs.writeFileSync(join(real, "file.js"), "edited");
        await sleep(400);
        return [files.includes(logical), raw.includes(logical), batches.includes(b)];
      };
      const target = await edit(a, join(b, "toA/file.js"));
      const control = await edit(b, join(b, "file.js"));
      console.log({ head, switchRoot, target, control });
      assert.deepEqual(control, [true, true, true]);
      assert.deepEqual(target, Array(3).fill(head && !switchRoot));
    } finally {
      await watcher.close();
      fs.rmSync(root, { recursive: true });
    }
  }
}
