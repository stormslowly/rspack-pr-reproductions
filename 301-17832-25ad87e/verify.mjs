import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { constants, copyFileSync, mkdirSync, unlinkSync } from "node:fs";
import { join, resolve } from "node:path";

const [base, head] = process.argv.slice(2);
assert(base && head, "node verify.mjs BASE_WORKTREE HEAD_WORKTREE");
assert.equal(process.platform, "linux");

for (const [tree, sha] of [
  [base, "1c850d5af338b963cb3a8fcec53093f207f4920d"],
  [head, "25ad87e8f28700a4710919f78d4ce69c8ecf2af3"],
]) {
  const cwd = resolve(tree);
  const run = (cmd, args) => execFileSync(cmd, args, { cwd, encoding: "utf8" }).trim();
  assert.equal(run("git", ["rev-parse", "HEAD"]), sha);
  run("git", ["diff", "--exit-code", "HEAD", "--", "Cargo.lock", "crates/rspack_watcher"]);
  const src = join(cwd, "crates/rspack_watcher_testing/examples");
  mkdirSync(src, { recursive: true });
  const dest = join(src, "scope_split_spurious.rs");
  copyFileSync(new URL("./scope_split_spurious.rs", import.meta.url), dest, constants.COPYFILE_EXCL);
  const target = join(cwd, "target");
  try {
    execFileSync(
      "cargo",
      ["build", "--locked", "-p", "rspack_watcher_testing", "--example", "scope_split_spurious"],
      { cwd, env: { ...process.env, CARGO_TARGET_DIR: target }, stdio: "inherit" },
    );
  } finally {
    unlinkSync(dest);
  }
  for (const mode of ["control", "runtime_child", "settled_edit"]) {
    const result = run(join(target, "debug/examples/scope_split_spurious"), [mode]);
    console.log(sha, mode, result);
    if (tree === head && mode === "runtime_child") {
      assert.equal(result, "agg=1 raw=1 parent=true mod=true");
    } else if (tree === head && mode === "settled_edit") {
      assert.equal(result, "agg=1 raw=2 parent=true mod=true");
    } else {
      assert.equal(result, "agg=0 raw=0 parent=false mod=false");
    }
  }
}
