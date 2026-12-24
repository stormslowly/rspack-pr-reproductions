import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
  constants,
  copyFileSync,
  mkdirSync,
  readFileSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { join, resolve } from "node:path";

const [base, head] = process.argv.slice(2);
assert.equal(process.platform, "darwin");
assert(base && head, "node verify.mjs BASE_WORKTREE HEAD_WORKTREE");

function build(tree, sha) {
  const cwd = resolve(tree);
  const git = (...args) =>
    execFileSync("git", args, { cwd, encoding: "utf8" }).trim();
  assert.equal(git("rev-parse", "HEAD"), sha);
  git(
    "diff",
    "--exit-code",
    "HEAD",
    "--",
    "Cargo.lock",
    "crates/rspack_watcher",
  );
  const crate = join(cwd, "crates/rspack_watcher");
  const target = join(cwd, "check");
  const manifest = join(crate, "Cargo.toml");
  const saved = [manifest, join(cwd, "Cargo.lock")].map((path) => [
    path,
    readFileSync(path),
  ]);
  const name = "replace_fold_17966";
  const dest = join(crate, "examples", name + ".rs");
  mkdirSync(join(crate, "examples"), { recursive: true });
  copyFileSync(
    new URL("./probe.rs", import.meta.url),
    dest,
    constants.COPYFILE_EXCL,
  );
  try {
    writeFileSync(manifest, '\n[dev-dependencies.log]\nversion = "=0.4.30"\n', {
      flag: "a",
    });
    execFileSync(
      "cargo",
      ["build", "-p", "rspack_watcher", "--example", name],
      {
        cwd,
        stdio: "inherit",
        env: {
          ...process.env,
          CARGO_TARGET_DIR: target,
          CARGO_INCREMENTAL: "0",
          CARGO_PROFILE_DEV_DEBUG: "0",
        },
      },
    );
    return join(target, "debug/examples", name);
  } finally {
    unlinkSync(dest);
    for (const [path, contents] of saved) writeFileSync(path, contents);
  }
}

const control = build(base, "d0b19fc840d5075e1ed640bf10b208eea8569a7d");
const reviewed = build(head, "f3992e17bedddd3d0945f445c3ab4978656873fc");
for (const [bin, n, mode, plan, lost] of [
  [control, 20, "preserve", "keep", false],
  [reviewed, 20, "preserve", "keep", false],
  [control, 4, "preserve", "widen", false],
  [reviewed, 4, "fresh", "widen", false],
  [reviewed, 4, "preserve", "widen", true],
]) {
  const line = execFileSync(bin, [String(n), mode, plan], {
    encoding: "utf8",
    timeout: 45000,
  }).trim();
  console.log(bin === control ? "base" : "head", n, mode, plan, line);
  const events = JSON.parse(line.slice(line.indexOf(" ")));
  assert.equal(line.split(" ")[0], "unchanged=" + lost);
  assert(!events.some((e) => e.startsWith("error:")));
  for (const kind of ["changed", "aggChanged"]) {
    assert.equal(events.includes(kind + ":d0"), !lost);
    assert(events.includes(kind + ":d1"));
    if (lost) assert(events.includes(kind + ":d2"));
  }
  if (lost) assert(!events.some((e) => e.endsWith(":d0")));
}
