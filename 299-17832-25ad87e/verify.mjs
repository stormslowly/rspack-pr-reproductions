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
  const dest = join(src, "alias_lifetime.rs");
  copyFileSync(new URL("./alias_lifetime.rs", import.meta.url), dest, constants.COPYFILE_EXCL);
  const target = join(cwd, "target");
  try {
    execFileSync("cargo", [
      "build", "--locked", "-p", "rspack_watcher_testing", "--example", "alias_lifetime",
    ], { cwd, env: { ...process.env, CARGO_TARGET_DIR: target }, stdio: "inherit" });
  } finally {
    unlinkSync(dest);
  }
  for (const mode of ["parent", "both"]) {
    const result = run(join(target, "debug/examples/alias_lifetime"), [mode]);
    console.log(sha, mode, result);
    const broken = tree === head && mode === "both";
    assert.equal(result, broken
      ? "remaining=1 old=true new=false edit=false/false former=true/true"
      : "remaining=0 old=false new=true edit=true/true former=false/false");
  }
}
