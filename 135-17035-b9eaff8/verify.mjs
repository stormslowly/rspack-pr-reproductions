import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
import { mkdirSync, readFileSync, writeFileSync, unlinkSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
const here = dirname(fileURLToPath(import.meta.url));
function run(key, sha, mode, want) {
  const cwd = resolve(process.env[key]);
  const git = (...args) =>
    execFileSync("git", args, { cwd, encoding: "utf8" }).trim();
  assert.equal(git("rev-parse", "HEAD"), sha);
  git("diff", "--quiet", "HEAD", "--", "crates/rspack_watcher/src");
  const examples = join(cwd, "crates/rspack_watcher/examples"),
    name = "review17035_nested_start_" + mode;
  mkdirSync(examples, { recursive: true });
  const file = join(examples, name + ".rs");
  const read = (n) => readFileSync(join(here, n + ".inc"), "utf8");
  writeFileSync(
    file,
    'include!(concat!(env!("CARGO_MANIFEST_DIR"),"/src/lib.rs"));\n' +
      read("fixture") +
      read(mode),
    { flag: "wx" },
  );
  try {
    const result = JSON.parse(
      execFileSync(
        "cargo",
        [
          "run",
          "--locked",
          "--quiet",
          "-p",
          "rspack_watcher",
          "--example",
          name,
        ],
        {
          cwd,
          encoding: "utf8",
          env: { ...process.env, CARGO_TARGET_DIR: join(cwd, "target") },
          stdio: ["ignore", "pipe", "inherit"],
        },
      ),
    );
    console.log(sha.slice(0, 10), mode, result);
    assert.deepEqual(result, want);
  } finally {
    unlinkSync(file);
  }
}
const caught = { depth255: true, depth256: true };
const missed = { depth255: true, depth256: false };
run("RSPACK_BASE", "e903db44117e602124a33cdf3220ceacbc3ed876", "public", caught);
run("RSPACK_HEAD", "b9eaff8b5a75499abf3b88dd82ab995ed6939178", "public", caught);
run("RSPACK_HEAD", "b9eaff8b5a75499abf3b88dd82ab995ed6939178", "staged", missed);
if (process.env.RSPACK_WIRED)
  run("RSPACK_WIRED", "1ad7ca356609fb4fbb3c55970acd2f16b24189e2", "public", missed);
