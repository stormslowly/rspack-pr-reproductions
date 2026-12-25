import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { resolve } from "node:path";

const [base, head] = process.argv.slice(2);
assert(base && head, "node verify.mjs BASE_WORKTREE HEAD_WORKTREE");
assert.equal(process.platform, "darwin");
const name = "rename_reports_a_regular_file_replacing_a_dangling_link_with_the_same_mtime";
const fixture = "crates/rspack_watcher_testing/tests/context_link_resolution.rs";
const blob = cwd => execFileSync("git", ["rev-parse", "HEAD:" + fixture], { cwd, encoding:"utf8" }).trim();
assert.equal(blob(base), blob(head));

for (const [cwd, sha] of [
  [base, "cec0a758bc22413325d421a08fc24073d596011d"],
  [head, "4d81a7e1338f04ae31204aed98d2c2f59ba45027"],
]) {
  assert.equal(execFileSync("git", ["rev-parse", "HEAD"], {cwd,encoding:"utf8"}).trim(),sha);
  execFileSync("git", ["diff","--exit-code","HEAD","--","Cargo.lock","crates/rspack_watcher",fixture],{cwd});
  const run = spawnSync("cargo", [
    "test", "--locked", "-j", "8", "-p", "rspack_watcher_testing",
    "--test", "context_link_resolution", name, "--", "--exact"
  ], {cwd, encoding: "utf8", env: {...process.env, CARGO_TARGET_DIR: resolve(cwd,"target"),
      CARGO_PROFILE_DEV_DEBUG:"0", RUSTC_WRAPPER:""}});
  const log = run.stdout + run.stderr;
  console.log(sha, log);
  if (cwd === base) {
    assert.equal(run.status, 0);
    assert(log.includes(name + " ... ok"));
  } else {
    assert.equal(run.status, 101);
    assert(log.includes(name + " ... FAILED"));
    assert(log.includes("context_link_resolution.rs:207:"));
    assert(log.includes('/ctx/link", Change)'));
  }
}
