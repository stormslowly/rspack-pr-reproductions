import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { constants, copyFileSync, mkdirSync, unlinkSync } from "node:fs";
import { join, resolve } from "node:path";

const [base, head] = process.argv.slice(2);
assert(base && head, "node verify.mjs BASE_WORKTREE HEAD_WORKTREE");
assert.equal(process.platform, "linux");
const changed = ["raw:dir", "aggregate:dir"];

for (const [path, sha] of [
  [base, "31f4fb9bb714a70eb1fb8d9bfcc45bdf5132fd9d"],
  [head, "101953a69c7af89c6e46179433c03a5ab88ef829"],
]) {
  const cwd = resolve(path);
  const run = (cmd, ...args) =>
    execFileSync(cmd, args, { cwd, encoding: "utf8" }).trim();
  assert.equal(run("git", "rev-parse", "HEAD"), sha);
  run("git", "diff", "--exit-code", "HEAD", "--", "Cargo.lock", "crates/rspack_watcher");
  const dir = join(cwd, "crates/rspack_watcher/examples");
  mkdirSync(dir, { recursive: true });
  const source = join(dir, "attach_18281.rs");
  const target = join(cwd, "target");
  copyFileSync(new URL("attach.rs", import.meta.url), source, constants.COPYFILE_EXCL);
  try {
    execFileSync("cargo", [
      "build", "--locked", "--target-dir", target, "-j", "12",
      "-p", "rspack_watcher", "--example", "attach_18281",
    ], { cwd, stdio: "inherit" });
  } finally {
    unlinkSync(source);
  }

  for (const mode of ["switch", "missing-first", "file-first", "quiet"]) {
    const output = run(join(target, "debug/examples/attach_18281"), mode);
    console.log(sha, mode, output);
    const events = Object.fromEntries(output.split("\n").map(line => {
      const i = line.indexOf(" ");
      return [line.slice(0, i), JSON.parse(line.slice(i + 1))];
    }));
    const observed = mode !== "quiet" && (path === base || mode === "file-first");
    assert.deepEqual(events, {
      initial: [],
      native: observed ? changed : [],
      attach: observed ? changed : [],
      edit: changed,
    });
  }
}
