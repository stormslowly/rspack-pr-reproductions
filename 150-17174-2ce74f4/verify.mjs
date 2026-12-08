import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { copyFileSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const [headPath] = process.argv.slice(2);
if (!headPath) {
  throw new Error("Usage: node verify.mjs <PR-head checkout>");
}

const expectedHead = "2ce74f4e4ee07e21387e366fe161aaef703c2bcd";
const repo = resolve(headPath);
const sha = execFileSync("git", ["-C", repo, "rev-parse", "HEAD"], {
  encoding: "utf8",
}).trim();
assert.equal(sha, expectedHead);

const scratch = mkdtempSync(join(tmpdir(), "rspack-link-resolver-depth-"));
try {
  copyFileSync(new URL("./main.rs", import.meta.url), join(scratch, "main.rs"));
  copyFileSync(join(repo, "Cargo.lock"), join(scratch, "Cargo.lock"));
  copyFileSync(join(repo, "rust-toolchain.toml"), join(scratch, "rust-toolchain.toml"));
  writeFileSync(
    join(scratch, "Cargo.toml"),
    `[package]
name = "link-resolver-depth-repro"
version = "0.1.0"
edition = "2021"

[[bin]]
name = "link-resolver-depth-repro"
path = "main.rs"

[dependencies]
rspack_paths = { path = ${JSON.stringify(join(repo, "crates/rspack_paths"))} }
rspack_watcher = { path = ${JSON.stringify(join(repo, "crates/rspack_watcher"))}, features = ["testing"] }
tempfile = "=3.27.0"
`,
  );

  const run = spawnSync("cargo", ["run", "--quiet"], {
    cwd: scratch,
    env: { ...process.env, CARGO_TARGET_DIR: join(scratch, "target") },
    encoding: "utf8",
  });
  if (run.error) throw run.error;
  assert.equal(run.status, 0, run.stderr || run.stdout);
  process.stdout.write(`head ${sha.slice(0, 7)}:\n${run.stdout}`);
} finally {
  rmSync(scratch, { recursive: true, force: true });
}
