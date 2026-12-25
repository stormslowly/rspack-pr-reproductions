import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { constants, copyFileSync, mkdirSync, unlinkSync } from "node:fs";
import { join, resolve } from "node:path";

const [base, head] = process.argv.slice(2);
assert(base && head, "node verify.mjs BASE_WORKTREE HEAD_WORKTREE");
assert.equal(process.platform, "linux");
for (const [tree, sha] of [
  [base, "c6d400c1c220c9e5d0610856359e34cca4199c2e"],
  [head, "3b58bbe6037d0cbfc58ac69a32eaa27f0b24acfc"],
]) {
  const cwd = resolve(tree);
  const run = (cmd, ...args) => execFileSync(cmd, args, {cwd, encoding:"utf8"}).trim();
  assert.equal(run("git", "rev-parse", "HEAD"), sha);
  run("git", "diff", "--exit-code", "HEAD", "--", "Cargo.lock", "crates/rspack_watcher");
  const dir = join(cwd, "crates/rspack_watcher/examples");
  mkdirSync(dir, {recursive:true});
  const dest = join(dir, "parent_swap.rs");
  copyFileSync("parent_swap.rs", dest, constants.COPYFILE_EXCL);
  try {
    execFileSync("cargo", [
      "build", "--locked", "-j", "12", "--target-dir", join(cwd, "target"),
      "-p", "rspack_watcher", "--example", "parent_swap"
    ], {cwd, stdio:"inherit"});
  } finally {
    unlinkSync(dest);
  }
  for (const [kind, mode] of [["parent", "fast"], ["parent", "delay"], ["link", "delay"]]) {
    const aggregate = kind === "parent" ? "changed:parent" : "changed:ctx";
    const output = run(join(cwd, "target/debug/examples/parent_swap"), mode, kind);
    console.log(sha, kind, mode, output);
    const lines = output.split("\n");
    const events = key => JSON.parse(lines.find(l => l.startsWith(key + " ")).slice(key.length + 1));
    const early = events("early");
    const late = events("replace");
    const split = tree === head && mode === "delay";
    if (mode === "delay") {
      const first = kind === "parent"
        ? ["context_remove:ctx", aggregate]
        : ["remove:ctx", "change:ctx", aggregate];
      assert.deepEqual(early, split ? first : []);
      assert(lines.includes("early_snapshot old=" + !split + " new=false"));
    }
    assert.equal([...early, ...late].filter(s => s === aggregate).length, split ? 2 : 1);
    assert(late.includes("change:new.js") && late.includes(aggregate));
    assert(lines.includes("old=false new=true"));
    assert(events("edit").includes(aggregate));
    assert.deepEqual(events("former"), []);
  }
}
