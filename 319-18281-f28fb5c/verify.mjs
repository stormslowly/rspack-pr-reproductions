import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { constants, copyFileSync, mkdirSync, unlinkSync } from "node:fs";
import { join, resolve } from "node:path";

const [base, head] = process.argv.slice(2);
assert(base && head, "node verify.mjs BASE_WORKTREE HEAD_WORKTREE");
assert.equal(process.platform, "linux");
for (const [path, sha] of [
  [base, "4f2eaf016b774b2e90ceacf356a4c8ab8a8a3127"],
  [head, "f28fb5c258069f96ff88c8766a4e4eeb2fbe559e"],
]) {
  const cwd = resolve(path);
  const run = (cmd, ...args) =>
    execFileSync(cmd, args, { cwd, encoding: "utf8" }).trim();
  assert.equal(run("git", "rev-parse", "HEAD"), sha);
  run("git", "diff", "--exit-code", "HEAD", "--", "Cargo.lock", "crates/rspack_watcher");
  const dir = join(cwd, "crates/rspack_watcher/examples");
  mkdirSync(dir, { recursive: true });
  const name = "context_swap_18281";
  const source = join(dir, name + ".rs");
  const target = join(cwd, "target");
  copyFileSync(new URL("swap.rs", import.meta.url), source, constants.COPYFILE_EXCL);
  try {
    execFileSync("cargo", [
      "build", "--locked", "--target-dir", target, "-j", "12",
      "-p", "rspack_watcher", "--example", name,
    ], { cwd, stdio: "inherit" });
  } finally {
    unlinkSync(source);
  }
  for (const mode of ["fast", "delay"]) {
    const output = run(join(target, "debug/examples", name), mode);
    console.log(sha, mode, output);
    const lines = output.split("\n");
    const events = key => JSON.parse(lines.find(l => l.startsWith(key + " ")).slice(key.length + 1));
    const early = events("early");
    const late = events("replace");
    const split = path === head && mode === "delay";
    if (mode === "delay") {
      assert.deepEqual(early, split ? ["change:ctx", "changed:ctx"] : []);
      assert(lines.includes("early_snapshot old=true new=false"));
    }
    const aggregates = [...early, ...late].filter(event => event === "changed:ctx");
    assert.equal(aggregates.length, split ? 2 : 1);
    assert(late.includes("change:new.js"));
    assert(late.includes("context_remove:old.js"));
    assert.equal(late.at(-1), "changed:ctx");
    assert(lines.includes("old=false new=true"));
    assert(events("edit").includes("changed:ctx"));
    assert.deepEqual(events("former"), []);
  }
}
