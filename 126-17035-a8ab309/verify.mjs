import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
const dir = dirname(fileURLToPath(import.meta.url));
const base = "73d3116be8b82cd9b7ab363004f973ec56577757";
const head = "a8ab309451ac21ffdfc876118431204fa86d2d92";
const wired = "549a738e8a1b46f8364a0a74837e20666e7d075b";
function run(key, sha, mode, alternate) {
  const cwd = resolve(process.env[key]);
  const git = (...args) =>
    execFileSync("git", args, { cwd, encoding: "utf8" }).trim();
  assert.equal(git("rev-parse", "HEAD"), sha);
  git("diff", "--quiet", "HEAD", "--", "crates/rspack_watcher/src");
  const example = "pr17035_case_spelling_" + mode;
  const examples = join(cwd, "crates/rspack_watcher/examples");
  mkdirSync(examples, { recursive: true });
  const file = join(examples, example + ".rs");
  const read = (name) => readFileSync(join(dir, name + ".inc"), "utf8");
  writeFileSync(
    file,
    'include!(concat!(env!("CARGO_MANIFEST_DIR"),"/src/lib.rs"));\n' +
      read("common") +
      read(mode),
    { flag: "wx" },
  );
  try {
    const result = JSON.parse(
      execFileSync(
        "cargo",
        [
          "run",
          "--quiet",
          "--locked",
          "-p",
          "rspack_watcher",
          "--example",
          example,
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
    assert.deepEqual(result, { exact: 0, alternate, realEdit: true });
  } finally {
    unlinkSync(file);
  }
}
execFileSync(process.execPath, [join(dir, "watchpack.cjs")], {
  stdio: "inherit",
});
run("RSPACK_BASE", base, "public", 0);
run("RSPACK_HEAD", head, "public", 0);
run("RSPACK_HEAD", head, "staged", 1);
if (process.env.RSPACK_WIRED) run("RSPACK_WIRED", wired, "public", 1);
