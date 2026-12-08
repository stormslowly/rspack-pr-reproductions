import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { constants, copyFileSync, unlinkSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const revisions = [
  ["base", "c70645e8e46a80870de40069262eb893dc56ecaf", process.env.RSPACK_BASE],
  ["head", "2f507cd3ec2b772375aa60a08cd98a55c5bfa618", process.env.RSPACK_HEAD],
];
const source = fileURLToPath(new URL("./probe.rs", import.meta.url));
for (const [label, sha, cwd] of revisions) {
  assert.ok(cwd, "Set RSPACK_BASE and RSPACK_HEAD to separate Rspack checkouts");
  assert.equal(execFileSync("git", ["rev-parse", "HEAD"], {cwd, encoding: "utf8"}).trim(), sha);
  const test = path.join(cwd, "crates/rspack_watcher_testing/tests/pr17146_alias_attach_notifications.rs");
  copyFileSync(source, test, constants.COPYFILE_EXCL);
  try {
    const output = execFileSync("cargo", ["test", "--config", "profile.test.package.rspack_watcher.opt-level=3", "--config", "profile.test.package.rspack_paths.opt-level=3", "--locked", "-p", "rspack_watcher_testing",
      "--test", "pr17146_alias_attach_notifications", "--", "--nocapture"], {
      cwd, env: { ...process.env, CARGO_TARGET_DIR: path.join(cwd, "target", "pr17146") },
      stdio: ["ignore", "pipe", "inherit"], encoding: "utf8",
    });
    const rows = [...output.matchAll(/^result n=(\d+) min=(\d+) max=(\d+) total=(\d+) real=(\d+)/gm)];
    assert.equal(rows.length, 2, output);
    for (const [row, n, min, max, total] of rows) {
      console.log(label, row);
      const perAlias = label === "head" ? Number(n) : 1;
      assert.equal(Number(min), perAlias);
      assert.equal(Number(max), perAlias);
      assert.equal(Number(total), perAlias * Number(n));
    }
  } finally {
    unlinkSync(test);
  }
}
