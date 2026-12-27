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
  const name = "nested_swap_18340";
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
  for (const watch of ["parent", "both"]) {
    for (const mode of ["slow", "fast"]) {
      const output = run(join(target, "debug/examples", name), mode, watch);
      console.log(sha, watch, mode, output);
      const events = Object.fromEntries(output.split("\n").map(line => {
        const boundary = line.indexOf(" ");
        return [line.slice(0, boundary), JSON.parse(line.slice(boundary + 1))];
      }));
      const swap = [...events.early, ...events.late];
      const child = swap.filter(e => e.endsWith(":child"));
      const removals = child.filter(e => e === "context_remove:child");
      const lost = path === head && mode === "fast";
      assert.equal(removals.length, lost ? 0 : 1);
      if (!lost) assert(child.indexOf("context_remove:child") < child.indexOf("change:child"));
      assert(child.includes("change:child"));
      assert(swap.includes("changed:parent"));
      assert.equal(child.filter(e => e === "remove:child").length, watch === "both" ? 1 : 0);
      assert.deepEqual(child.filter(e => /^(changed|deleted):/.test(e)),
        watch === "both" ? ["deleted:child", "changed:child"] : []);
      assert(events.edit.includes("change:file.js"));
      assert(events.edit.includes("changed:parent"));
      assert.equal(events.edit.includes("changed:child"), watch === "both");
      assert(!events.edit.includes("context_remove:child"));
    }
  }
}
