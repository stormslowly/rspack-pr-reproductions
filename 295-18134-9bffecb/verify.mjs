import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { constants, copyFileSync, mkdirSync, unlinkSync } from "node:fs";
import { join, resolve } from "node:path";

const [base, head] = process.argv.slice(2);
assert(base && head, "node verify.mjs BASE_WORKTREE HEAD_WORKTREE");
assert.equal(process.platform, "linux");

for (const [tree, sha] of [
  [base, "cec0a758bc22413325d421a08fc24073d596011d"],
  [head, "9bffecb2e07023ae02311a2aa1caf55e3d224d4f"],
]) {
  const cwd = resolve(tree);
  const target = join(cwd, "target");
  const run = (cmd, args) =>
    execFileSync(cmd, args, { cwd, encoding: "utf8" }).trim();
  assert.equal(run("git", ["rev-parse", "HEAD"]), sha);
  run("git", ["diff", "--exit-code", "HEAD", "--", "Cargo.lock", "crates/rspack_watcher"]);
  const src = join(cwd, "crates/rspack_watcher/examples");
  mkdirSync(src, { recursive: true });
  const dest = join(src, "empty_swap.rs");
  copyFileSync("empty_swap.rs", dest, constants.COPYFILE_EXCL);
  try {
    execFileSync("cargo", [
      "build", "--locked", "-j", "18", "-p", "rspack_watcher", "--example", "empty_swap",
    ], { cwd, env: { ...process.env, CARGO_TARGET_DIR: target }, stdio: "inherit" });
  } finally {
    unlinkSync(dest);
  }

  for (const mode of ["sibling", "alone"]) {
    const result = run(join(target, "debug/examples/empty_swap"), [mode]);
    console.log(sha, mode, result);
    const [, before, swap, after, created, former] = result.split("\n");
    const time = line => Number(line.match(/^safe_time (\d+)$/)[1]);
    if (tree === head && mode === "alone") {
      assert.equal(swap, "swap []");
      assert.equal(time(after), time(before));
    } else {
      assert.equal(swap, 'swap ["remove:ctx", "change:ctx", "changed:ctx"]');
      assert(time(after) > time(before));
    }
    assert(created.includes('"change:new.js"'));
    assert(created.includes('"changed:ctx"'));
    assert.equal(former, "former []");
  }
}
