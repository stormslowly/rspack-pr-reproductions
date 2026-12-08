import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { constants, copyFileSync, unlinkSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const revisions = [
  ["base", "c70645e8e46a80870de40069262eb893dc56ecaf", process.env.RSPACK_BASE],
  ["head", "90bd2f1b91ba7155a73d6dfa496d1193fc9db3ca", process.env.RSPACK_HEAD],
];
const source = fileURLToPath(new URL("./probe.rs", import.meta.url));
const removal = new Map();
for (const [label, sha, cwd] of revisions) {
  assert.ok(cwd, "Set RSPACK_BASE and RSPACK_HEAD to separate Rspack checkouts");
  assert.equal(execFileSync("git", ["rev-parse", "HEAD"], {cwd, encoding: "utf8"}).trim(), sha);
  const test = path.join(cwd, "crates/rspack_watcher_testing/tests/pr17146_shared_scaling.rs");
  copyFileSync(source, test, constants.COPYFILE_EXCL);
  try {
    const output = execFileSync("cargo", ["test", "--config", "profile.test.package.rspack_watcher.opt-level=3", "--config", "profile.test.package.rspack_paths.opt-level=3", "--locked", "-p", "rspack_watcher_testing",
      "--test", "pr17146_shared_scaling", "--", "--nocapture"], {
      cwd, env: { ...process.env, CARGO_TARGET_DIR: path.join(cwd, "target", "pr17146") },
      stdio: ["ignore", "pipe", "inherit"], encoding: "utf8",
    });
    const rows = [...output.matchAll(/^sample (direct|linked) (\d+) (\d+) (\d+)/gm)];
    assert.equal(rows.length, 18, output);
    for (const mode of ["direct", "linked"]) {
      for (const count of [4096, 8192, 16384]) {
        const matches = rows.filter(row => row[1] === mode && Number(row[2]) === count);
        assert.equal(matches.length, 3);
        const times = matches.map(row => Number(row[4])).sort((a, b) => a - b);
        removal.set([label, mode, count].join("/"), times[1]);
        console.log(label, mode, count, "withdrawal ms", times, "median", times[1]);
      }
    }
  } finally {
    unlinkSync(test);
  }
}
const largest = removal.get("head/linked/16384");
assert.ok(largest > 3 * removal.get("base/linked/16384"), "linked withdrawal vs merge base");
assert.ok(largest > 3 * removal.get("head/direct/16384"), "same-revision direct-path control");
assert.ok(largest > 2.5 * removal.get("head/linked/8192"), "growth when doubling the linked paths");
