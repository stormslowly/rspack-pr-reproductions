import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { constants, copyFileSync, mkdirSync, unlinkSync } from "node:fs";
import { join, resolve } from "node:path";

assert.equal(process.platform, "darwin");
assert.notEqual(process.getuid(), 0);
assert.equal(process.argv.length, 4, "node verify.mjs BASE_WORKTREE HEAD_WORKTREE");
const example = "chmod_18046";
for (const [i, sha] of [
  "0ca6b4431b50268df18a0b934baf4c1c46abbae2",
  "7f62dbe24c043516a793221f20af8111453f297a",
].entries()) {
  const head = i === 1;
  const cwd = resolve(process.argv[i + 2]);
  const run = (cmd, args) => execFileSync(cmd, args, { cwd, encoding: "utf8" }).trim();
  assert.equal(run("git", ["rev-parse", "HEAD"]), sha);
  run("git", ["diff", "--exit-code", "HEAD", "--", "Cargo.lock", "crates/rspack_watcher"]);
  const target = join(cwd, "target");
  const dir = join(cwd, "crates/rspack_watcher/examples");
  const dest = join(dir, example + ".rs");
  mkdirSync(dir, { recursive: true });
  copyFileSync(example + ".rs", dest, constants.COPYFILE_EXCL);
  try {
    execFileSync("cargo", ["build", "--locked", "-p", "rspack_watcher", "--example", example], {
      cwd, stdio: "inherit", env: { ...process.env, CARGO_TARGET_DIR: target },
    });
  } finally {
    unlinkSync(dest);
  }
  const output = run(join(target, "debug/examples", example), []);
  console.log(sha, output);
  const lines = Object.fromEntries(output.split("\n").map(line => {
    const pos = line.indexOf(" ");
    return [line.slice(0, pos), line.slice(pos + 1)];
  }));
  assert.equal(lines.initial, "[]");
  for (const step of ["live", "restore"]) {
    if (head) assert.equal(lines[step], "[]");
    else {
      assert.match(lines[step], /"change:generated"/);
      assert.match(lines[step], /"changed:generated"/);
    }
  }
  assert.match(lines.control, /"change:generated"/);
  assert.match(lines.control, /"changed:generated"/);
}
