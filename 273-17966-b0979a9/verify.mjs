import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const [base, head] = process.argv.slice(2).map((p) => p && resolve(p));
assert(base && head, "node verify.mjs BASE_WORKTREE HEAD_WORKTREE");
assert.equal(process.platform, "darwin", "FSEvents only");
const trials = process.env.TRIALS ?? "20";
const run = (cmd, args, opts = {}) =>
  execFileSync(cmd, args, { encoding: "utf8", ...opts }).trim();

for (const [tree, sha] of [
  [base, "3652b099e9fbd68bea7f7a306fa1b9e3b0ddc7f8"],
  [head, "b0979a9204a3e0fb4a88ec4017799e19693aa6ea"],
]) {
  assert.equal(run("git", ["-C", tree, "rev-parse", "HEAD"]), sha);
  const examples = join(tree, "crates/rspack_watcher/examples");
  mkdirSync(examples, { recursive: true });
  copyFileSync(join(here, "probe.rs"), join(examples, "fold_transition_repro.rs"));
  run("cargo", ["build", "--release", "-p", "rspack_watcher", "--example", "fold_transition_repro"], {
    cwd: tree,
    stdio: ["ignore", "pipe", "inherit"],
  });
}

const probe = (tree, added) => {
  const out = run(join(tree, "target/release/examples/fold_transition_repro"), [], {
    env: { ...process.env, VERBOSE: "1", TRIALS: trials, INITIAL_DIRS: "19", ADDED_DIRS: String(added) },
    timeout: 600_000,
  });
  for (const l of out.split("\n")) if (!l.includes("missing 0/")) console.log("  " + l);
  const line = out.split("\n").find((l) => l.startsWith("RESULT"));
  const [, lossy, missing, created] = line.match(/trials_with_loss=(\d+) missing=(\d+)\/(\d+)/);
  return { lossy: +lossy, missing: +missing, created: +created };
};

console.log("base 3652b09, 19 -> 21 dirs");
const b = probe(base, 2);
console.log("head b0979a9, 19 -> 19 dirs (no fold, control)");
const c = probe(head, 0);
console.log("head b0979a9, 19 -> 21 dirs (fold)");
const h = probe(head, 2);

assert.equal(b.missing, 0, "base should keep every created file");
assert.equal(c.missing, 0, "head without folding should keep every created file");
assert(h.missing > 0, "head folding should lose at least one created file");
console.log("REPRODUCED: files created right before the fold never reach the watcher on head");
