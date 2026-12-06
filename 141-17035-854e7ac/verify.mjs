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
    name = "review17035_nested_snapshot_" + mode;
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
const fresh = { nested: true, direct: true };
const stale = { nested: false, direct: true };
run("RSPACK_BASE", "e903db44117e602124a33cdf3220ceacbc3ed876", "public", fresh);
run("RSPACK_HEAD", "854e7aceae892d97fc8ad638d0005a20042a8c23", "public", fresh);
run("RSPACK_HEAD", "854e7aceae892d97fc8ad638d0005a20042a8c23", "staged", stale);
if (process.env.RSPACK_WIRED)
  run("RSPACK_WIRED", "3a3cc7d4cadebde5567e462524ee503bd88ec660", "public", stale);
