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
  const dest = join(src, "teardown_false_handover.rs");
  copyFileSync(
    new URL("./teardown_false_handover.rs", import.meta.url),
    dest,
    constants.COPYFILE_EXCL,
  );
  const target = join(cwd, "target");
  try {
    execFileSync(
      "cargo",
      ["build", "--locked", "-p", "rspack_watcher_testing", "--example", "teardown_false_handover"],
      { cwd, env: { ...process.env, CARGO_TARGET_DIR: target }, stdio: "inherit" },
    );
  } finally {
    unlinkSync(dest);
  }
  for (const mode of ["sibling", "child_keep", "child_hop"]) {
    const result = run(join(target, "debug/examples/teardown_false_handover"), [mode]);
    console.log(sha, mode, result);
    if (tree === base) {
      assert.equal(result, "owner=false waiter_dir=false before=Entry after=Entry");
    } else if (mode === "sibling") {
      assert.equal(result, "owner=true waiter_dir=false before=Entry after=Entry");
    } else {
      assert.equal(result, "owner=true waiter_dir=false before=Entry after=ExistenceOnly");
    }
  }
}
