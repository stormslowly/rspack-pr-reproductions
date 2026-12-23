import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { constants, copyFileSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

const [base, head] = process.argv.slice(2);
assert.equal(process.platform, "darwin");
assert(base && head, "node verify.mjs BASE_WORKTREE HEAD_WORKTREE");
const probes = [
  ["fold", "270-17966-b313158", 20, "d0", "d1", "d2"],
  ["narrow", "271-17966-2b38b57", 21, "index.js", "first.js", "second.js"],
];

function build(tree, sha) {
  const cwd = resolve(tree);
  const git = (...args) => execFileSync("git", args, { cwd, encoding: "utf8" }).trim();
  assert.equal(git("rev-parse", "HEAD"), sha);
  git("diff", "--exit-code", "HEAD", "--", "Cargo.lock", "crates/rspack_watcher");
  const crate = join(cwd, "crates/rspack_watcher");
  const target = join(cwd, "check");
  const manifest = join(crate, "Cargo.toml");
  const lock = join(cwd, "Cargo.lock");
  const saved = [manifest, lock].map(path => [path, readFileSync(path)]);
  const files = [];
  mkdirSync(join(crate, "examples"), { recursive: true });
  try {
    for (const [name, id] of probes) {
      const dest = join(crate, "examples", name + "_17966.rs");
      copyFileSync(new URL("../" + id + "/probe.rs", import.meta.url), dest, constants.COPYFILE_EXCL);
      files.push(dest);
    }
    writeFileSync(manifest, '\n[dev-dependencies.log]\nversion = "=0.4.30"\n', { flag: "a" });
    execFileSync("cargo", ["build", "-p", "rspack_watcher",
      ...probes.flatMap(([name]) => ["--example", name + "_17966"])], {
      cwd, stdio: "inherit",
      env: { ...process.env, CARGO_TARGET_DIR: target, CARGO_INCREMENTAL: "0", CARGO_PROFILE_DEV_DEBUG: "0" },
    });
    return join(target, "debug/examples");
  } finally {
    for (const file of files) unlinkSync(file);
    for (const [path, contents] of saved) writeFileSync(path, contents);
  }
}

const control = build(base, "d0b19fc840d5075e1ed640bf10b208eea8569a7d");
const reviewed = build(head, "a14850ddc060a60d46f77b63cd9207a2c5449332");
for (const [name, , count, victim, first, second] of probes) {
  for (const [bin, n, expected] of [
    [control, count, "null"],
    [reviewed, count - 1, "null"],
    [reviewed, count, "stale"],
  ]) {
    const line = execFileSync(join(bin, name + "_17966"), [String(n)], {
      encoding: "utf8", timeout: 45000,
    }).trim();
    console.log(bin === control ? "base" : "head", name, n, line);
    const events = JSON.parse(line.slice(line.indexOf(" ")));
    assert.equal(line.split(" ")[0], expected);
    assert(!events.some(e => e.startsWith("error:")));
    for (const kind of ["deleted", "aggDeleted"]) {
      assert.equal(events.filter(e => e === kind + ":" + victim).length, expected === "null" ? 1 : 0);
    }
    for (const kind of ["changed", "aggChanged"]) {
      assert(events.includes(kind + ":" + first));
      if (expected === "stale") assert(events.includes(kind + ":" + second));
    }
  }
}
