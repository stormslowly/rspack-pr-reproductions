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
    name = "review17035_latest_optional_spelling_" + mode;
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
const caught = { plain: true, dot: true, separator: true };
const missed = { plain: true, dot: false, separator: false };
run("RSPACK_BASE", "e903db44117e602124a33cdf3220ceacbc3ed876", "public", caught);
run("RSPACK_HEAD", "f939a4ce6ddd1089ec25c49cda4dd4cdf78e0364", "public", caught);
run("RSPACK_HEAD", "f939a4ce6ddd1089ec25c49cda4dd4cdf78e0364", "staged", missed);
if (process.env.RSPACK_WIRED)
  run("RSPACK_WIRED", "6a028c7927cea1e1a8c7eea30af8e8c122d81f39", "public", missed);
