import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { constants, copyFileSync, mkdirSync, unlinkSync } from "node:fs";
import { join, resolve } from "node:path";

const [base, head] = process.argv.slice(2);
assert(base && head, "node verify.mjs BASE_WORKTREE HEAD_WORKTREE");
assert.equal(process.platform, "linux");

for (const [tree, sha] of [
  [base, "cec0a758bc22413325d421a08fc24073d596011d"],
  [head, "4d81a7e1338f04ae31204aed98d2c2f59ba45027"],
]) {
  const cwd = resolve(tree);
  const target = join(cwd, "target");
  const run = (cmd, args) =>
    execFileSync(cmd, args, { cwd, encoding: "utf8" }).trim();
  assert.equal(run("git", ["rev-parse", "HEAD"]), sha);
  run("git", ["diff", "--exit-code", "HEAD", "--", "Cargo.lock", "crates/rspack_watcher"]);
  const src = join(cwd, "crates/rspack_watcher/examples");
  mkdirSync(src, { recursive: true });
  const dest = join(src, "recovery.rs");
  copyFileSync("recovery.rs", dest, constants.COPYFILE_EXCL);
  try {
    execFileSync("cargo", [
      "build", "--locked", "-j", "18", "-p", "rspack_watcher", "--features", "testing", "--example", "recovery",
    ], { cwd, env: { ...process.env, CARGO_TARGET_DIR: target }, stdio: "inherit" });
  } finally {
    unlinkSync(dest);
  }

  const result = run(join(target, "debug/examples/recovery"), []);
  console.log(sha, result);
  const rows = result.split("\n");
  const hit = "pre.js=true snapshot=true";
  if (tree === base) {
    assert.deepEqual(rows, ["batch=1 " + hit]);
  } else {
    assert.match(rows[0], /^batch=1 pre.js=false snapshot=(true|false)$/);
    assert.equal(rows[1], "batch=2 " + hit);
  }
}
