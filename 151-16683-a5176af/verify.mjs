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
  write("tsconfig.json", { extends: "preset/tsconfig.json" });
  for (const name of ["one", "two"]) {
    write(`map-${name}.json`, { packages: {
      app: { url: ".", dependencies: { preset: "preset" } },
      preset: { url: `./presets/${name}` },
    } });
    write(`presets/${name}/tsconfig.json`, { compilerOptions: { paths: { "@alias": ["./value.js"] } } });
    write(`presets/${name}/value.js`, `module.exports = "${name}";`);
  }
  write("node_modules/preset/tsconfig.json", { compilerOptions: { paths: { "@alias": ["../../presets/one/value.js"] } } });
  for (const [index, [kind, sha]] of revisions.entries()) {
    const checkout = resolve(checkouts[index]);
    assert.equal(execFileSync("git", ["-C", checkout, "rev-parse", "HEAD"], {encoding: "utf8"}).trim(), sha);
    const project = join(temp, kind);
    mkdirSync(project);
    copyFileSync(join(checkout, "Cargo.lock"), join(project, "Cargo.lock"));
    copyFileSync(join(checkout, "rust-toolchain.toml"), join(project, "rust-toolchain.toml"));
    copyFileSync(new URL("./main.rs", import.meta.url), join(project, "main.rs"));
    writeFileSync(join(project, "Cargo.toml"), `[package]
name = "package-map-repro-151"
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
    assert.equal(out, kind === "head" ? 'alias=presets/one/value.js tracks_tsconfig=true tracks_map=false\ndirect_tracks_map=true\nafter_map_edit=presets/two/value.js' : 'alias=presets/one/value.js tracks_tsconfig=true tracks_map=false');
  }
} finally {
  rmSync(temp, { recursive: true, force: true });
}
