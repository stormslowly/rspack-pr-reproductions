import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
const here = path.dirname(fileURLToPath(import.meta.url));
function run(key, sha, mode, expected) {
  const cwd = process.env[key];
  assert.ok(cwd);
  const exec = (cmd, args, opts = {}) =>
    execFileSync(cmd, args, { cwd, encoding: "utf8", ...opts });
  assert.equal(exec("git", ["rev-parse", "HEAD"]).trim(), sha);
  exec("git", ["diff", "--quiet", "HEAD", "--", "crates/rspack_watcher/src"]);
  const name = "review_17035_recovery_new_sub_" + mode;
  const dir = path.join(cwd, "crates/rspack_watcher/examples");
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, name + ".rs");
  const code = (part) =>
    fs.readFileSync(path.join(here, part + ".inc"), "utf8");
  fs.writeFileSync(
    file,
    'include!(concat!(env!("CARGO_MANIFEST_DIR"),"/src/lib.rs"));\n' +
      code("common") +
      code(mode),
    { flag: "wx" },
  );
  try {
    const r = JSON.parse(
      exec(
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
          env: { ...process.env, CARGO_TARGET_DIR: path.join(cwd, "target") },
          stdio: ["ignore", "pipe", "inherit"],
        },
      ),
    );
    console.log(sha.slice(0, 10), mode, r);
    assert.deepEqual(r, {
      falseRemoves: expected,
      realEdit: true,
      realDelete: true,
    });
  } finally {
    fs.unlinkSync(file);
  }
}
const base = "73d3116be8b82cd9b7ab363004f973ec56577757",
  head = "a8ab309451ac21ffdfc876118431204fa86d2d92",
  wired = "549a738e8a1b46f8364a0a74837e20666e7d075b";
execFileSync(process.execPath, [path.join(here, "watchpack.cjs")], {
  stdio: "inherit",
});
run("RSPACK_BASE", base, "public", 0);
run("RSPACK_HEAD", head, "public", 0);
run("RSPACK_HEAD", head, "staged", 1);
if (process.env.RSPACK_PREVIOUS)
  run(
    "RSPACK_PREVIOUS",
    "5667cf0a4c1676edda0296db23755a3638007b85",
    "staged",
    0,
  );
if (process.env.RSPACK_WIRED) run("RSPACK_WIRED", wired, "public", 1);
