import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { constants, copyFileSync, mkdirSync, unlinkSync } from "node:fs";
import { join, resolve } from "node:path";

const [base, head] = process.argv.slice(2);
assert(base && head, "node verify.mjs BASE_WORKTREE HEAD_WORKTREE");
assert.equal(process.platform, "linux");

for (const [tree, sha] of [
  [base, "fd010f5a573e3aaf1b6b6ae37c32c862d549d627"],
  [head, "51864a9a5421894c07418710a854a2ba8137470d"],
]) {
  const cwd = resolve(tree);
  const target = join(cwd, "target");
  const run = (cmd, args) =>
    execFileSync(cmd, args, { cwd, encoding: "utf8" }).trim();
  assert.equal(run("git", ["rev-parse", "HEAD"]), sha);
  run("git", ["diff", "--exit-code", "HEAD", "--", "Cargo.lock", "crates/rspack_watcher"]);
  const src = join(cwd, "crates/rspack_watcher/examples");
  mkdirSync(src, { recursive: true });
  const dest = join(src, "replacement.rs");
  copyFileSync("replacement.rs", dest, constants.COPYFILE_EXCL);
  try {
    execFileSync("cargo", [
      "build", "--locked", "-j", "8", "-p", "rspack_watcher", "--example", "replacement",
    ], { cwd, env: { ...process.env, CARGO_TARGET_DIR: target }, stdio: "inherit" });
  } finally {
    unlinkSync(dest);
  }

  for (const mode of ["sibling", "alone"]) {
    const result = run(join(target, "debug/examples/replacement"), [mode]);
    console.log(sha, mode, result);
    const [replace, snapshot, edit, control, former] = result.split("\n");
    const stale = tree === head && mode === "alone";
    assert.equal(snapshot, stale ? "old=true new=false" : "old=false new=true");
    assert.equal(replace.includes("changed:ctx"), !stale);
    assert.equal(edit.includes("change:new.js"), !stale);
    assert.equal(edit.includes("changed:ctx"), !stale);
    assert(control.includes("changed:ctx"));
    assert.equal(former.includes("changed:ctx"), stale);
    if (stale) {
      assert.equal(replace, "replace []");
      assert.equal(edit, "edit []");
    } else {
      assert.equal(former, "former []");
    }
  }
}
