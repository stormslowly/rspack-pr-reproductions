import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { constants, copyFileSync, mkdirSync, unlinkSync } from "node:fs";
import { join, resolve } from "node:path";

const [base, head] = process.argv.slice(2);
assert(base && head, "node verify.mjs BASE_WORKTREE HEAD_WORKTREE");
assert.equal(process.platform, "linux");
const real = ["raw:real", "aggregate:real"];
const alias = ["raw:alias", "aggregate:alias"];
const both = ["raw:alias", "raw:real", "aggregate:alias", "aggregate:real"];

for (const [path, sha] of [
  [base, "31f4fb9bb714a70eb1fb8d9bfcc45bdf5132fd9d"],
  [head, "7750092f28c9e667222069fd0bd9aaa42595733a"],
]) {
  const cwd = resolve(path);
  const run = (cmd, ...args) =>
    execFileSync(cmd, args, { cwd, encoding: "utf8" }).trim();
  assert.equal(run("git", "rev-parse", "HEAD"), sha);
  run("git", "diff", "--exit-code", "HEAD", "--", "Cargo.lock", "crates/rspack_watcher");
  const dir = join(cwd, "crates/rspack_watcher/examples");
  mkdirSync(dir, { recursive: true });
  const source = join(dir, "shared_missing_18281.rs");
  const target = join(cwd, "target");
  copyFileSync(new URL("shared.rs", import.meta.url), source, constants.COPYFILE_EXCL);
  try {
    execFileSync("cargo", [
      "build", "--locked", "--target-dir", target, "-j", "12",
      "-p", "rspack_watcher", "--example", "shared_missing_18281",
    ], { cwd, stdio: "inherit" });
  } finally {
    unlinkSync(source);
  }

  for (const mode of ["shared", "solo", "direct"]) {
    const output = run(join(target, "debug/examples/shared_missing_18281"), mode);
    console.log(sha, mode, output);
    const events = Object.fromEntries(output.split("\n").map(line => {
      const i = line.indexOf(" ");
      return [line.slice(0, i), JSON.parse(line.slice(i + 1))];
    }));
    const onHead = path === head;
    const native = { shared: onHead ? alias : both, solo: onHead ? [] : real, direct: [] };
    const first = { shared: [], solo: onHead ? real : [], direct: both };
    assert.deepEqual(events, { initial: [], native: native[mode], first: first[mode], second: [] });
  }
}
