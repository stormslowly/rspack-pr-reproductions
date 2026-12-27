import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { constants, copyFileSync, mkdirSync, unlinkSync } from "node:fs";
import { join, resolve } from "node:path";

const [base, head] = process.argv.slice(2);
assert(base && head, "node verify.mjs BASE_WORKTREE HEAD_WORKTREE");
assert.equal(process.platform, "linux");

for (const [path, sha] of [
  [base, "61245c5924174122b2a37fe436c9038dc3e4afbe"],
  [head, "be398d06d9f371842f3b4eb31235c9da12c095d7"],
]) {
  const cwd = resolve(path);
  const run = (cmd, ...args) =>
    execFileSync(cmd, args, { cwd, encoding: "utf8" }).trim();
  assert.equal(run("git", "rev-parse", "HEAD"), sha);
  run("git", "diff", "--exit-code", "HEAD", "--", "Cargo.lock", "crates/rspack_watcher");
  const dir = join(cwd, "crates/rspack_watcher/examples");
  mkdirSync(dir, { recursive: true });
  const name = "initial_edit_remove_18340";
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
  for (const mode of ["remove", "edit"]) {
    const output = run(join(target, "debug/examples", name), mode);
    console.log(sha, mode, output);
    const events = Object.fromEntries(output.split("\n").map(line => {
      const boundary = line.indexOf(" ");
      return [line.slice(0, boundary), JSON.parse(line.slice(boundary + 1))];
    }));
    const missed = path === head && mode === "edit";
    assert.deepEqual(events.live, missed ? [] : ["context_remove:file.js", "changed:parent"]);
    assert.deepEqual(events.settled, []);
    assert(events.recreate.includes("change:file.js"));
    assert(events.recreate.includes("changed:parent"));
    assert(!events.recreate.includes("context_remove:file.js"));
  }
}
