import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { constants, copyFileSync, mkdirSync, unlinkSync } from "node:fs";
import { join, resolve } from "node:path";

assert.equal(process.platform, "linux");
assert.equal(process.argv.length, 4, "node verify.mjs BASE_WORKTREE HEAD_WORKTREE");
const revisions = [
  "34809760ea7d6277bfc18ad9de71a73376f94942",
  "a392eaf10d3040dd9585f1c4537fa8212b248318",
];

for (const [index, revision] of revisions.entries()) {
  const cwd = resolve(process.argv[2 + index]);
  const git = (...args) => execFileSync("git", args, { cwd, encoding: "utf8" }).trim();
  assert.equal(git("rev-parse", "HEAD"), revision);
  git("diff", "--exit-code", "HEAD", "--", "Cargo.lock", "crates/rspack_watcher");
  console.log(revision);
  const name = "watch_ack_18645";
  const examples = join(cwd, "crates/rspack_watcher/examples");
  mkdirSync(examples, { recursive: true });
  const source = join(examples, name + ".rs");
  copyFileSync(new URL("subscribe.rs", import.meta.url), source, constants.COPYFILE_EXCL);
  const target = join(cwd, "target");
  try {
    execFileSync("cargo", [
      "build", "--locked", "-q", "-j", "10", "-p", "rspack_watcher",
      "--example", name, "--target-dir", target,
    ], { cwd, stdio: "inherit", env: { ...process.env, CARGO_PROFILE_DEV_DEBUG: "0" } });
  } finally {
    unlinkSync(source);
  }
  for (const [mode, capacity] of [["cold", 1], ["warm", 2], ["warm", 1], ["async", 1]]) {
    const line = execFileSync(join(target, "debug/examples", name), [mode, String(capacity)], {
      cwd, encoding: "utf8", timeout: 15000,
    }).trim();
    console.log(line);
    const ready = index === 0 || mode === "cold" || capacity === 2;
    assert.equal(line, `${mode} capacity=${capacity} watch_before_read=${ready} raw=2 aggregate=2 closed`);
  }
}
