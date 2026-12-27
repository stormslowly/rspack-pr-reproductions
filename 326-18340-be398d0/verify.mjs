import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { constants, copyFileSync, mkdirSync, unlinkSync } from "node:fs";
import { join, resolve } from "node:path";

const [base, head] = process.argv.slice(2);
assert(base && head, "node verify.mjs BASE_WORKTREE HEAD_WORKTREE");
assert(["linux", "darwin"].includes(process.platform));

for (const [path, sha] of [
  [base, "61245c5924174122b2a37fe436c9038dc3e4afbe"],
  [head, "be398d06d9f371842f3b4eb31235c9da12c095d7"],
]) {
  const cwd = resolve(path);
  const run = (cmd, ...args) =>
    execFileSync(cmd, args, { cwd, encoding: "utf8" }).trim();
  assert.equal(run("git", "rev-parse", "HEAD"), sha);
  run("git", "diff", "--exit-code", "HEAD", "--", "Cargo.lock", "crates/rspack_watcher");
  const dir = join(cwd, "crates/rspack_watcher/examples");
  mkdirSync(dir, { recursive: true });
  const name = "missing_type_swap_18340";
  const source = join(dir, name + ".rs");
  const target = join(cwd, "target", "clean");
  copyFileSync(new URL("probe.rs", import.meta.url), source, constants.COPYFILE_EXCL);
  try {
    execFileSync("cargo", [
      "build", "--locked", "--target-dir", target, "-j", "6",
      "-p", "rspack_watcher", "--example", name,
    ], { cwd, stdio: "inherit" });
  } finally {
    unlinkSync(source);
  }
  const modes = process.platform === "darwin" ? ["native"] : ["plain", "delay"];
  for (const mode of modes) {
    const output = run(join(target, "debug/examples", name), mode);
    console.log(sha, mode, output);
    const events = Object.fromEntries(output.split("\n").map(line => {
      const boundary = line.indexOf(" ");
      return [line.slice(0, boundary), JSON.parse(line.slice(boundary + 1))];
    }));
    assert(events.initial.includes("change:config"));
    assert(events.initial.includes("changed:config"));
    const raw = events.swap.filter(e => /^(remove|change):config$/.test(e))
      .filter((e, i, all) => e !== all[i - 1]);
    const cycle = ["remove:config", "change:config"];
    assert.deepEqual(raw, path === head && mode !== "plain" ? [...cycle, ...cycle] : cycle);
    assert(events.swap.includes("changed:config"));
    assert(!events.swap.includes("deleted:config"));
    assert.deepEqual(events.remove, ["remove:config", "deleted:config"]);
  }
}
