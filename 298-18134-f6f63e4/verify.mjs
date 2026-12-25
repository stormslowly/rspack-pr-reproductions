import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { constants, copyFileSync, mkdirSync, unlinkSync } from "node:fs";
import { join, resolve } from "node:path";

const [base, head] = process.argv.slice(2);
assert(base && head, "node verify.mjs BASE_WORKTREE HEAD_WORKTREE");
assert.equal(process.platform, "linux");

for (const [tree, sha] of [
  [base, "cec0a758bc22413325d421a08fc24073d596011d"],
  [head, "f6f63e4516299396e39fdec88c23a1a55345d73f"],
]) {
  const cwd = resolve(tree);
  const target = join(cwd, "target");
  const run = (cmd, args) =>
    execFileSync(cmd, args, { cwd, encoding: "utf8" }).trim();
  assert.equal(run("git", ["rev-parse", "HEAD"]), sha);
  run("git", ["diff", "--exit-code", "HEAD", "--", "Cargo.lock", "crates/rspack_watcher"]);
  const src = join(cwd, "crates/rspack_watcher/examples");
  mkdirSync(src, { recursive: true });
  const dest = join(src, "pending.rs");
  copyFileSync("pending.rs", dest, constants.COPYFILE_EXCL);
  try {
    execFileSync("cargo", [
      "build", "--locked", "-j", "18", "-p", "rspack_watcher", "--example", "pending",
    ], { cwd, env: { ...process.env, CARGO_TARGET_DIR: target }, stdio: "inherit" });
  } finally {
    unlinkSync(dest);
  }

  for (const mode of ["sibling", "withdraw"]) {
    const result = run(join(target, "debug/examples/pending"), [mode]);
    console.log(sha, mode, result);
    const [, replacement, snapshot, edit, create, former] = result.split("\n");
    if (tree === head && mode === "withdraw") {
      assert.equal(replacement, "replace []");
      assert.equal(snapshot, "old=true new=false");
      assert.equal(edit, "edit []");
      assert.equal(create, "control []");
    } else {
      assert(replacement.includes('"changed:ctx"'));
      assert.equal(snapshot, "old=false new=true");
      assert(edit.includes('"change:new.js"') && edit.includes('"changed:ctx"'));
      assert(create.includes('"change:control.js"') && create.includes('"changed:ctx"'));
    }
    assert.equal(former, "former []");
  }
}
