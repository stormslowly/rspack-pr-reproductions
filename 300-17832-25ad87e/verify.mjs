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
  const dest = join(src, "poll_retarget.rs");
  copyFileSync(new URL("./poll_retarget.rs", import.meta.url), dest, constants.COPYFILE_EXCL);
  const target = join(cwd, "target");
  try {
    execFileSync("cargo", [
      "build", "--locked", "-p", "rspack_watcher_testing", "--example", "poll_retarget",
    ], { cwd, env: { ...process.env, CARGO_TARGET_DIR: target }, stdio: "inherit" });
  } finally {
    unlinkSync(dest);
  }
  for (const mode of ["create", "retarget"]) {
    const result = run(join(target, "debug/examples/poll_retarget"), [mode]);
    console.log(sha, mode, result);
    if (tree === base) {
      assert.equal(result, mode === "create"
        ? "raw=0 batches=1 snapshot=false"
        : "raw=0 batches=0 snapshot=false");
    } else if (mode === "create") {
      assert.equal(result, "raw=1 batches=1 snapshot=true");
    } else {
      assert.equal(result, "raw=2 batches=2 snapshot=true");
    }
  }
}
