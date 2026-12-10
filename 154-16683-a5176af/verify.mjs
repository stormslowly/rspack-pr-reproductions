import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, copyFileSync, rmSync } from "node:fs";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";

const revisions = [
  ["base", "c04056283648885145b00fce37e270323a25cbca"],
  ["head", "a5176af72432e502d516d07677e14164b6cbd8fd"],
];
const checkouts = process.argv.slice(2);
assert.equal(checkouts.length, 2, "node verify.mjs <base checkout> <head checkout>");
const temp = mkdtempSync(join(tmpdir(), "rspack-package-map-"));
const fixture = join(temp, "fixture");
const write = (name, contents) => {
  mkdirSync(resolve(fixture, name, ".."), { recursive: true });
  writeFileSync(join(fixture, name), typeof contents === "string" ? contents : JSON.stringify(contents));
};
try {
  write("app/package.json", { name: "app", exports: { "./self": "./self.cjs" } });
  write("previous/package.json", { name: "app", exports: { "./self": "./self.cjs" } });
  write("app/self.cjs", "module.exports = 'current';");
  write("previous/self.cjs", "module.exports = 'previous';");
  write("app/entry.cjs", "console.log(require('app/self'));");
  write("map.json", { packages: {
    current: { url: "./app", dependencies: { app: "previous" } },
    previous: { url: "./previous" },
  } });

  const native = (flags) => execFileSync(process.execPath, [...flags, "app/entry.cjs"], {
    cwd: fixture, encoding: "utf8",
  }).trim();
  const plain = native([]);
  const mapped = native(["--experimental-package-map=map.json"]);
  console.log("Node", process.version, "plain:", plain, "mapped:", mapped);
  assert.equal(plain, "current");
  assert.equal(mapped, "previous");
  for (const [index, [kind, sha]] of revisions.entries()) {
    const checkout = resolve(checkouts[index]);
    assert.equal(execFileSync("git", ["-C", checkout, "rev-parse", "HEAD"], {encoding: "utf8"}).trim(), sha);
    const project = join(temp, kind);
    mkdirSync(project);
    copyFileSync(join(checkout, "Cargo.lock"), join(project, "Cargo.lock"));
    copyFileSync(join(checkout, "rust-toolchain.toml"), join(project, "rust-toolchain.toml"));
    copyFileSync(new URL("./main.rs", import.meta.url), join(project, "main.rs"));
    writeFileSync(join(project, "Cargo.toml"), `[package]
name = "package-map-repro-154"
version = "0.1.0"
edition = "2021"
[[bin]]
name = "probe"
path = "main.rs"
[features]
mapped = []
[dependencies]
futures = "0.3"
rspack_resolver = { path = ${JSON.stringify(join(checkout, "crates/rspack_resolver"))}, default-features = false }
`);
    const features = kind === "head" ? ["--features", "mapped"] : [];
    const out = execFileSync("cargo", ["run", "--quiet", ...features, "--", fixture], {
      cwd: project,
      env: { ...process.env, CARGO_TARGET_DIR: process.env.CARGO_TARGET_DIR || join(temp, "target") },
      encoding: "utf8",
    }).trim();
    console.log(kind, sha.slice(0, 7), out);
    assert.equal(out, "app/self.cjs");
  }
} finally {
  rmSync(temp, { recursive: true, force: true });
}
