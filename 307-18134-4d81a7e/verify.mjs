import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { constants, copyFileSync, mkdirSync, unlinkSync } from "node:fs";
import { join, resolve } from "node:path";

const [base, head] = process.argv.slice(2);
assert(base && head, "node verify.mjs BASE_WORKTREE HEAD_WORKTREE");
assert.equal(process.platform, "linux");

for (const [tree, sha] of [
  [base, "cec0a758bc22413325d421a08fc24073d596011d"],
  [head, "4d81a7e1338f04ae31204aed98d2c2f59ba45027"],
]) {
  const cwd = resolve(tree);
  const target = join(cwd, "target");
  const run = (cmd, args) =>
    execFileSync(cmd, args, { cwd, encoding: "utf8" }).trim();
  assert.equal(run("git", ["rev-parse", "HEAD"]), sha);
  run("git", ["diff", "--exit-code", "HEAD", "--", "Cargo.lock", "crates/rspack_watcher"]);
  const src = join(cwd, "crates/rspack_watcher/examples");
  mkdirSync(src, { recursive: true });
  const dest = join(src, "burst.rs");
  copyFileSync("burst.rs", dest, constants.COPYFILE_EXCL);
  try {
    execFileSync("cargo", [
      "build", "--locked", "-j", "18", "-p", "rspack_watcher", "--config", "profile.dev.package.rspack_watcher.opt-level=3",
      "--config", "profile.dev.package.rspack_paths.opt-level=3",
      "--config", "profile.dev.package.camino.opt-level=3",
      "--config", "profile.dev.package.slotmap.opt-level=3",
      "--config", "profile.dev.package.notify.opt-level=3",
      "--config", "profile.dev.package.tokio.opt-level=3",
      "--example", "burst",
    ], { cwd, env: { ...process.env, CARGO_TARGET_DIR: target }, stdio: "inherit" });
  } finally {
    unlinkSync(dest);
  }
}

const median = xs => xs.toSorted((a,b) => a-b)[Math.floor(xs.length/2)];
for (const count of [0, 1024, 4096]) {
  const times = [];
  for (const tree of [base, head]) {
    const output = execFileSync(resolve(tree, "target/debug/examples/burst"),
      [String(count)], {encoding:"utf8"}).trim();
    const rows = output.split("\n").map(line=>line.split(" ").map(Number));
    assert.equal(rows.length,4);
    const us = median(rows.slice(1).map(row=>row[1]));
    times.push(us);
    console.log(count, tree===base?"base":"head", rows, "median_us",us);
  }
  console.log("ratio", times[1]/times[0]);
  if(count===4096) assert(times[1]>times[0]*2, "slowdown did not reproduce");
}
