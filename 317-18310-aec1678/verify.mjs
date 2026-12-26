import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { constants, copyFileSync, mkdirSync, unlinkSync } from "node:fs";
import { join, resolve } from "node:path";

const [base, head] = process.argv.slice(2);
assert(base && head, "node verify.mjs BASE_WORKTREE HEAD_WORKTREE");
assert.equal(process.platform, "linux");
for (const [tree, sha, expected] of [
  [base, "f2dbf56ab1359a4be743a17cd032e8616d3ebacb", 1],
  [head, "aec16789a6655967628721147ae8b47c919868ab", 0],
]) {
  const cwd = resolve(tree);
  const run = (cmd, ...args) =>
    execFileSync(cmd, args, { cwd, encoding: "utf8", timeout: 30000 }).trim();
  assert.equal(run("git", "rev-parse", "HEAD"), sha);
  run("git", "diff", "--exit-code", "HEAD", "--", "Cargo.lock", "crates/rspack_watcher");
  const name = "overlap_18310";
  const examples = join(cwd, "crates/rspack_watcher/examples");
  mkdirSync(examples, { recursive: true });
  const source = join(examples, name + ".rs");
  const target = join(cwd, "target");
  copyFileSync(new URL("./overlap.rs", import.meta.url), source, constants.COPYFILE_EXCL);
  try {
    execFileSync("cargo", [
      "build", "--locked", "--target-dir", target,
      "-p", "rspack_watcher", "--example", name,
    ], { cwd, stdio: "inherit" });
  } finally {
    unlinkSync(source);
  }

  const lines = run(join(target, "debug/examples", name)).split("\n");
  assert(lines.includes("swapped"));
  const after = lines.slice(lines.indexOf("swapped") + 1);
  const count = label => after.filter(line => line === label).length;
  const raw = count("delete file");
  const aggregate = count("aggregate deleted file");
  console.log(sha, { raw, aggregate, after });
  assert.equal(raw, expected);
  assert.equal(aggregate, expected);
  if (expected) assert(after.indexOf("delete file") < after.indexOf("aggregate deleted file"));
  assert.equal(count("aggregate changed file") + count("change file"), 0);
  assert(count("aggregate context") >= 1);
  assert.equal(after.at(-1), "file null");
}
