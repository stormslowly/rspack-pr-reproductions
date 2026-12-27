import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { constants, copyFileSync, mkdirSync, unlinkSync } from "node:fs";
import { join, resolve } from "node:path";

const [base, head] = process.argv.slice(2);
assert(base && head, "node verify.mjs BASE_WORKTREE HEAD_WORKTREE");
assert.equal(process.platform, "linux");
for (const [path, sha] of [
  [base, "61245c5924174122b2a37fe436c9038dc3e4afbe"],
  [head, "30dab0574672311f5cc7eacc524a88c89ec69e06"],
]) {
  const cwd = resolve(path);
  const run = (cmd, ...args) =>
    execFileSync(cmd, args, { cwd, encoding: "utf8" }).trim();
  assert.equal(run("git", "rev-parse", "HEAD"), sha);
  run("git", "diff", "--exit-code", "HEAD", "--", "Cargo.lock", "crates/rspack_watcher");
  const dir = join(cwd, "crates/rspack_watcher/examples");
  mkdirSync(dir, { recursive: true });
  const name = "initial_18340";
  const source = join(dir, name + ".rs");
  const target = join(cwd, "target");
  copyFileSync(new URL("probe.rs", import.meta.url), source, constants.COPYFILE_EXCL);
  try {
    execFileSync("cargo", [
      "build", "--locked", "--target-dir", target, "-j", "12",
      "-p", "rspack_watcher", "--example", name,
    ], { cwd, stdio: "inherit" });
  } finally {
    unlinkSync(source);
  }
  for (const mode of ["after", "during"]) {
    const output = run(join(target, "debug/examples", name), mode);
    console.log(sha, mode, output);
    const events = Object.fromEntries(output.split("\n").map(line => {
      const boundary = line.indexOf(" ");
      return [line.slice(0, boundary), JSON.parse(line.slice(boundary + 1))];
    }));
    assert(events.initial.includes("changed:child"), "live entry observed before removal");
    const swap = [...events.early, ...events.late, ...events.settled];
    const missed = path === head && mode === "during";
    const raw = swap.filter(e => /^(remove|context_remove|change):child$/.test(e));
    assert.deepEqual(raw, missed
      ? ["change:child"]
      : ["remove:child", "context_remove:child", "change:child"]);
    const reports = swap.filter(e => /^(changed|deleted):child$/.test(e));
    if (missed) {
      assert.deepEqual(reports, []);
    } else {
      assert.equal(reports.at(-1), "changed:child");
    }
    assert(events.late.includes("changed:parent"));
    assert(events.edit.includes("change:file.js"));
    assert(events.edit.includes("changed:parent"));
  }
}
