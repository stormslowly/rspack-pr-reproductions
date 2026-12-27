import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { constants, copyFileSync, mkdirSync, unlinkSync } from "node:fs";
import { join, resolve } from "node:path";

const [base, head] = process.argv.slice(2);
assert(base && head, "node verify.mjs BASE_WORKTREE HEAD_WORKTREE");
assert.equal(process.platform, "linux");

for (const [path, sha] of [
  [base, "61245c5924174122b2a37fe436c9038dc3e4afbe"],
  [head, "b558fc882ce8f465820b3fc6d994ee3efe79f7ad"],
]) {
  const cwd = resolve(path);
  const run = (cmd, ...args) =>
    execFileSync(cmd, args, { cwd, encoding: "utf8" }).trim();
  assert.equal(run("git", "rev-parse", "HEAD"), sha);
  run("git", "diff", "--exit-code", "HEAD", "--", "Cargo.lock", "crates/rspack_watcher");
  const dir = join(cwd, "crates/rspack_watcher/examples");
  mkdirSync(dir, { recursive: true });
  const name = "unreadable_recovery_18340";
  const source = join(dir, name + ".rs");
  const target = join(cwd, "target");
  copyFileSync(new URL("repro.rs", import.meta.url), source, constants.COPYFILE_EXCL);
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
    const events = Object.fromEntries(output.split("\n").map(line => {
      const boundary = line.indexOf(" ");
      return [line.slice(0, boundary), JSON.parse(line.slice(boundary + 1))];
    }));
    assert(events.initial.includes("remove:ctx"));
    assert(events.initial.includes("deleted:ctx"));
    const dead = path === head && mode === "delay";
    if (dead) {
      assert.deepEqual(events.after_remove, []);
      assert.deepEqual(events.recreate, []);
      assert.equal(events.has_new, false);
      assert.deepEqual(events.edit, []);
    } else {
      assert(events.after_remove.includes("remove:ctx"));
      assert(events.after_remove.includes("deleted:ctx"));
      assert(events.recreate.includes("change:ctx"));
      assert(events.recreate.includes("change:new.js"));
      assert(events.recreate.includes("changed:ctx"));
      assert.equal(events.has_new, true);
      assert(events.edit.includes("change:new.js"));
      assert(events.edit.includes("changed:ctx"));
    }
  }
}
