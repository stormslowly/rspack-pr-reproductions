import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
function run(key, revision, mode, expected) {
  const cwd = resolve(process.env[key]);
  const git = (...args) =>
    execFileSync("git", args, { cwd, encoding: "utf8" }).trim();
  assert.equal(git("rev-parse", "HEAD"), revision);
  git("diff", "--quiet", "HEAD", "--", "crates/rspack_watcher/src");
  const examples = join(cwd, "crates/rspack_watcher/examples");
  mkdirSync(examples, { recursive: true });
  const name = "pr17035_downgrade_registration_" + mode;
  const file = join(examples, name + ".rs");
  const read = (part) => readFileSync(join(here, part + ".inc"), "utf8");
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
          "--quiet",
          "--locked",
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
    console.log(revision.slice(0, 10), mode, result);
    if (mode === "staged") {
      assert.deepEqual(result, { demoted: false, demotedMissing: false });
    } else {
      assert.deepEqual(result, {
        ordinary: true,
        demoted: expected,
        ordinaryMissing: true,
        demotedMissing: expected,
      });
    }
  } finally {
    unlinkSync(file);
  }
}
for (const scenario of [
  "ordinary",
  "demote",
  "ordinary-missing",
  "demote-missing",
]) {
  execFileSync(
    process.execPath,
    [join(here, "compiler.cjs"), "watchpack", scenario, "NEW"],
    { stdio: "inherit" },
  );
}
run("RSPACK_BASE", "73d3116be8b82cd9b7ab363004f973ec56577757", "public", true);
run("RSPACK_HEAD", "5644a10baa0447207cd470588df4cd470ad07563", "public", true);
run("RSPACK_HEAD", "5644a10baa0447207cd470588df4cd470ad07563", "staged", false);
if (process.env.RSPACK_WIRED)
  run(
    "RSPACK_WIRED",
    "de4c04ddad96f95927c3c79c48eb6f582b29359e",
    "public",
    false,
  );
