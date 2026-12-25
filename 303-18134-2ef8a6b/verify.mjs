import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { constants, copyFileSync, mkdirSync, unlinkSync } from "node:fs";
import { join, resolve } from "node:path";

const [base, head] = process.argv.slice(2);
assert(base && head, "node verify.mjs BASE_WORKTREE HEAD_WORKTREE");
assert.equal(process.platform, "linux");

for (const [tree, sha] of [
  [base, "cec0a758bc22413325d421a08fc24073d596011d"],
  [head, "2ef8a6bf3b7298b047b96f6f3e4a81ec0428f5cb"],
]) {
  const cwd = resolve(tree);
  const target = join(cwd, "target");
  const run = (cmd, args) =>
    execFileSync(cmd, args, { cwd, encoding: "utf8" }).trim();
  assert.equal(run("git", ["rev-parse", "HEAD"]), sha);
  run("git", ["diff", "--exit-code", "HEAD", "--", "Cargo.lock", "crates/rspack_watcher"]);
  const src = join(cwd, "crates/rspack_watcher/examples");
  mkdirSync(src, { recursive: true });
  const dest = join(src, "nested.rs");
  copyFileSync("nested.rs", dest, constants.COPYFILE_EXCL);
  try {
    execFileSync("cargo", [
      "build", "--locked", "-j", "18", "-p", "rspack_watcher", "--example", "nested",
    ], { cwd, env: { ...process.env, CARGO_TARGET_DIR: target }, stdio: "inherit" });
  } finally {
    unlinkSync(dest);
  }

  for (const mode of ["together", "split"]) {
    const result = run(join(target, "debug/examples/nested"), [mode]);
    console.log(sha, mode, result);
    const [, replacement, snapshot, edit, create, former] = result.split("\n");
    if (tree === head && mode === "split") {
      assert.equal(replacement, "replace []");
      assert.equal(snapshot, "old=true new=false");
      assert.equal(edit, "edit []");
      assert.equal(create, "control []");
    } else {
      assert(replacement.includes('"changed:sub"'));
      assert.equal(snapshot, "old=false new=true");
      assert(edit.includes('"change:new.js"') && edit.includes('"changed:sub"'));
      assert(create.includes('"change:control.js"') && create.includes('"changed:sub"'));
    }
    assert.equal(former, "former []");
  }
}
