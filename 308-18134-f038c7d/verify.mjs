import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { constants, copyFileSync, mkdirSync, unlinkSync } from "node:fs";
import { join, resolve } from "node:path";

const [base, head] = process.argv.slice(2);
assert(base && head, "node verify.mjs BASE_WORKTREE HEAD_WORKTREE");
assert.equal(process.platform, "linux");

for (const [tree, sha] of [
  [base, "cec0a758bc22413325d421a08fc24073d596011d"],
  [head, "f038c7d4f30b3891d49b27d98b73a4e6ac9e4687"],
]) {
  const cwd = resolve(tree);
  const target = join(cwd, "target");
  const run = (cmd, args) =>
    execFileSync(cmd, args, { cwd, encoding: "utf8" }).trim();
  assert.equal(run("git", ["rev-parse", "HEAD"]), sha);
  run("git", ["diff", "--exit-code", "HEAD", "--", "Cargo.lock", "crates/rspack_watcher"]);
  const src = join(cwd, "crates/rspack_watcher/examples");
  mkdirSync(src, { recursive: true });
  const dest = join(src, "mixed.rs");
  copyFileSync("mixed.rs", dest, constants.COPYFILE_EXCL);
  try {
    execFileSync("cargo", [
      "build", "--locked", "-j", "18", "-p", "rspack_watcher", "--example", "mixed",
    ], { cwd, env: { ...process.env, CARGO_TARGET_DIR: target }, stdio: "inherit" });
  } finally {
    unlinkSync(dest);
  }

  for (const mode of ["native", "delay"]) {
    const result = run(join(target, "debug/examples/mixed"), [mode]);
    console.log(sha, mode, result);
    const [, early, initialSnapshot, late, snapshot, edit, create, former] = result.split("\n");
    assert.equal(snapshot, "old=false new=true");
    assert(edit.includes('"change:new.js"') && edit.includes('"changed:ctx"'));
    assert(create.includes('"change:control.js"') && create.includes('"changed:ctx"'));
    assert.equal(former, "former []");
    if (mode === "delay") {
      const events = early + late;
      const count = token => events.split('"' + token + '"').length - 1;
      assert.equal(count("changed:ctx"), tree === head ? 2 : 1);
      assert.equal(count("change:new.js"), tree === head ? 2 : 1);
      if (tree === head) {
        assert.equal(initialSnapshot, "early old=false new=true");
        assert(early.includes('"changed:ctx"'));
        assert(late.includes('"remove:ctx"') && late.includes('"changed:ctx"'));
      } else {
        assert.equal(early, "early []");
        assert.equal(initialSnapshot, "early old=true new=false");
      }
    }
  }
}
