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
  for (const linked of [false, true]) {
    const root = fs.realpathSync(fs.mkdtempSync(join(tmpdir(), "ignored-link-")));
    const src = join(root, "src");
    const alias = join(src, "pkg");
    const data = linked ? join(root, "data") : alias;
    const ignored = join(alias, "generated.js");
    const watcher = new NativeWatcher({ followSymlinks: true, aggregateTimeout: 40, ignored });
    const raw = [], batches = [];
    try {
      fs.mkdirSync(src);
      fs.mkdirSync(data);
      if (linked) fs.symlinkSync(data, alias);
      for (const name of ["generated.js", "source.js"]) fs.writeFileSync(join(data, name), "initial");
      watcher.watch([[], []], [[src], []], [[], []], BigInt(Date.now()), (err, result) => {
        assert.ifError(err);
        batches.push(...result.changedFiles);
      }, event => raw.push(event.path));
      await sleep(500);
      const files = watcher.collectTimeInfoEntries().fileTimestamps.entries.map(e => e.path);
      const edit = async name => {
        raw.length = batches.length = 0;
        fs.writeFileSync(join(data, name), "edited");
        await sleep(400);
        return [files.includes(join(alias, name)), raw.includes(join(alias, name)), batches.includes(src)];
      };
      const generated = await edit("generated.js");
      const source = await edit("source.js");
      console.log({ head, linked, generated, source });
      assert.deepEqual(generated, Array(3).fill(head && linked));
      assert.deepEqual(source, Array(3).fill(head || !linked));
    } finally {
      await watcher.close();
      fs.rmSync(root, { recursive: true });
    }
  }
}
