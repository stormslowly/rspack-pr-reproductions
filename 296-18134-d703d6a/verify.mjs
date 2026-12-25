import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { constants, copyFileSync, mkdirSync, unlinkSync } from "node:fs";
import { join, resolve } from "node:path";

const [base, head] = process.argv.slice(2);
assert(base && head, "node verify.mjs BASE_WORKTREE HEAD_WORKTREE");
assert.equal(process.platform, "linux");

for (const [tree, sha] of [
  [base, "cec0a758bc22413325d421a08fc24073d596011d"],
  [head, "d703d6a8d6a4c3923cab20b2fb9cfebb826cfc73"],
]) {
  const cwd = resolve(tree);
  const target = join(cwd, "target");
  const run = (cmd, args) =>
    execFileSync(cmd, args, { cwd, encoding: "utf8" }).trim();
  assert.equal(run("git", ["rev-parse", "HEAD"]), sha);
  run("git", ["diff", "--exit-code", "HEAD", "--", "Cargo.lock", "crates/rspack_watcher"]);
  const src = join(cwd, "crates/rspack_watcher/examples");
  mkdirSync(src, { recursive: true });
  const dest = join(src, "late_remove.rs");
  copyFileSync("late_remove.rs", dest, constants.COPYFILE_EXCL);
  try {
    execFileSync("cargo", [
      "build", "--locked", "-j", "18", "-p", "rspack_watcher", "--example", "late_remove",
    ], { cwd, env: { ...process.env, CARGO_TARGET_DIR: target }, stdio: "inherit" });
  } finally {
    unlinkSync(dest);
  }

  for (const mode of ["continuous", "rearm"]) {
    const result = run(join(target, "debug/examples/late_remove"), [mode]);
    console.log(sha, mode, result);
    const [initial, swap, before, idle, late, after, edit, former] = result.split("\n");
    const time = line => Number(line.match(/^safe_time (\d+)$/)[1]);
    assert.equal(initial, "initial []");
    assert.equal(swap, 'swap ["remove:ctx", "change:ctx", "change:sub", "change:input.js", "changed:ctx"]');
    assert.equal(idle, "before_release []");
    if (tree === head) {
      assert.equal(late, 'late ["change:sub", "change:input.js", "changed:ctx"]');
      assert(time(after) > time(before));
    } else {
      assert.equal(late, "late []");
      assert.equal(time(after), time(before));
    }
    assert(edit.includes('"change:input.js"') && edit.includes('"changed:ctx"'));
    assert.equal(former, "former []");
  }
}
