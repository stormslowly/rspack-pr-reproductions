import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
  constants,
  copyFileSync,
  mkdirSync,
  unlinkSync,
  mkdtempSync,
  rmdirSync,
} from "node:fs";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
const [base, head] = process.argv.slice(2);
assert.equal(process.platform, "darwin");
assert(base && head, "node verify.mjs BASE_WORKTREE HEAD_WORKTREE");
const dir = mkdtempSync(join(tmpdir(), "swap-check-"));
const swap = join(dir, "swap");
execFileSync("cc", ["swap.c", "-o", swap]);
for (const [tree, sha] of [
  [base, "d0b19fc840d5075e1ed640bf10b208eea8569a7d"],
  [head, "b57e5b72f9eb051a3e25b34be960be2f3936f4b1"],
]) {
  const cwd = resolve(tree);
  const run = (command, args) =>
    execFileSync(command, args, {
      cwd,
      encoding: "utf8",
      timeout: 60000,
      env: { ...process.env, SWAP_EXE: swap },
    }).trim();
  assert.equal(run("git", ["rev-parse", "HEAD"]), sha);
  run("git", [
    "diff",
    "--exit-code",
    "HEAD",
    "--",
    "Cargo.lock",
    "crates/rspack_watcher",
  ]);
  const src = join(cwd, "crates/rspack_watcher/examples");
  mkdirSync(src, { recursive: true });
  const dest = join(src, "link_check.rs");
  copyFileSync("link.rs", dest, constants.COPYFILE_EXCL);
  const target = join(cwd, "check");
  try {
    execFileSync(
      "cargo",
      ["build", "--locked", "-p", "rspack_watcher", "--example", "link_check"],
      {
        cwd,
        stdio: "inherit",
        env: {
          ...process.env,
          CARGO_PROFILE_DEV_DEBUG: "0",
          CARGO_INCREMENTAL: "0",
          CARGO_TARGET_DIR: target,
        },
      },
    );
  } finally {
    unlinkSync(dest);
  }
  for (const mode of ["initial", "swap"]) {
    const result = run(join(target, "debug/examples/link_check"), [mode]);
    console.log(sha, mode, result);
    const last = result.split("\n").at(-1);
    const lost = tree === head && mode === "swap";
    assert(!result.includes("error:"));
    assert(last.includes("agg:control"));
    assert.equal(last.includes("present=true"), lost);
    for (const key of ["remove:pkg", "aggRemove:pkg"])
      assert.equal(last.includes(key), !lost);
  }
}

unlinkSync(swap);
rmdirSync(dir);
