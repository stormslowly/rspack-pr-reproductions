import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { constants, copyFileSync, mkdirSync, unlinkSync } from "node:fs";
import { join, resolve } from "node:path";

const [base, head] = process.argv.slice(2);
assert(base && head, "node verify.mjs BASE_WORKTREE HEAD_WORKTREE");
assert.equal(process.platform, "linux");

for (const [tree, sha] of [
  [base, "cec0a758bc22413325d421a08fc24073d596011d"],
  [head, "a4eff9b9e4ef87a3e9924b1cebe889c2a73f1372"],
]) {
  const cwd = resolve(tree);
  const target = join(cwd, "target");
  const run = (cmd, args) =>
    execFileSync(cmd, args, { cwd, encoding: "utf8" }).trim();
  assert.equal(run("git", ["rev-parse", "HEAD"]), sha);
  run("git", ["diff", "--exit-code", "HEAD", "--", "Cargo.lock", "crates/rspack_watcher"]);
  const src = join(cwd, "crates/rspack_watcher/examples");
  mkdirSync(src, { recursive: true });
  const dest = join(src, "alias_unlink.rs");
  copyFileSync("alias_unlink.rs", dest, constants.COPYFILE_EXCL);
  try {
    execFileSync("cargo", [
      "build", "--locked", "-j", "18", "-p", "rspack_watcher", "--example", "alias_unlink",
    ], { cwd, env: { ...process.env, CARGO_TARGET_DIR: target }, stdio: "inherit" });
  } finally {
    unlinkSync(dest);
  }

  for (const mode of ["solo", "both"]) {
    const output = run(join(target, "debug/examples/alias_unlink"), [mode]);
    console.log(sha, mode, output);
    const lines = output.split("\n");
    const events = label => JSON.parse(lines.find(s => s.startsWith(label + " ")).slice(label.length + 1));
    const regression = tree === head && mode !== "solo";
    const deleted = path => ["remove:" + path, "deleted:" + path];
    const alias = deleted("alias/ctx");
    const direct = mode === "both" ? deleted("parent/ctx") : [];
    assert.deepEqual(events("unlink").sort(), [...direct, ...(regression ? [] : alias)].sort());
    const snapshots = lines.filter(s => s.startsWith("alias/ctx "));
    assert(snapshots[0].includes("OnlySafeTimeEntry"));
    assert.equal(snapshots[1], regression ? snapshots[0] : "alias/ctx Some(Null)");
    if (mode === "both") {
      assert.equal(lines.filter(s => s.startsWith("parent/ctx "))[1], "parent/ctx Some(Null)");
    }
    assert.deepEqual(events("former"), regression ? alias : []);
    assert.equal(snapshots[2], "alias/ctx Some(Null)");
    assert(snapshots[3].includes("OnlySafeTimeEntry"));
    for (const step of ["restore", "new"]) {
      assert(events(step).includes("changed:alias/ctx"));
      if (mode === "both") assert(events(step).includes("changed:parent/ctx"));
    }
  }
}
