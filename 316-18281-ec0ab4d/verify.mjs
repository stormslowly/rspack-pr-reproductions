import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { constants, copyFileSync, mkdirSync, unlinkSync } from "node:fs";
import { join, resolve } from "node:path";

const [base, head] = process.argv.slice(2);
assert(base && head, "node verify.mjs BASE_WORKTREE HEAD_WORKTREE");
assert.equal(process.platform, "linux");
assert.notEqual(process.getuid(), 0, "Run as a user subject to directory permissions");

for (const [path, sha] of [
  [base, "31f4fb9bb714a70eb1fb8d9bfcc45bdf5132fd9d"],
  [head, "ec0ab4d58a763fada52e58f63a1ba4b107aaf7c1"],
]) {
  const cwd = resolve(path);
  const run = (cmd, ...args) =>
    execFileSync(cmd, args, { cwd, encoding: "utf8" }).trim();
  assert.equal(run("git", "rev-parse", "HEAD"), sha);
  run("git", "diff", "--exit-code", "HEAD", "--", "Cargo.lock", "crates/rspack_watcher");
  const name = "poll_nested_18281";
  const examples = join(cwd, "crates/rspack_watcher/examples");
  mkdirSync(examples, { recursive: true });
  const source = join(examples, name + ".rs");
  const target = join(cwd, "target");
  copyFileSync(new URL("poll.rs", import.meta.url), source, constants.COPYFILE_EXCL);
  try {
    execFileSync("cargo", [
      "build", "--locked", "--target-dir", target, "-j", "12",
      "-p", "rspack_watcher", "--example", name,
    ], { cwd, stdio: "inherit" });
  } finally {
    unlinkSync(source);
  }
  const output = run(join(target, "debug/examples", name)).split("\n");
  const events = output.slice(output.indexOf("locked"));
  console.log(sha, events);
  const lost = path === base ? ["context-remove child", "aggregate src"] : [];
  assert.deepEqual(events, [
    "locked", ...lost, "tracked false", "restored",
    "change child", "change index.js", "aggregate src",
  ]);
}
