import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { constants, copyFileSync, unlinkSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const revisions = [
  ["base", "c70645e8e46a80870de40069262eb893dc56ecaf", process.env.RSPACK_BASE],
  ["head", "e3da3328a772a72770d263a32be91e4d5fe2b9cf", process.env.RSPACK_HEAD],
];
const source = fileURLToPath(new URL("./probe.rs", import.meta.url));
for (const [label, sha, cwd] of revisions) {
  assert.ok(cwd, "Set RSPACK_BASE and RSPACK_HEAD to separate Rspack checkouts");
  assert.equal(execFileSync("git", ["rev-parse", "HEAD"], {cwd, encoding: "utf8"}).trim(), sha);
  const test = path.join(cwd, "crates/rspack_watcher_testing/tests/pr17146_retarget_file.rs");
  copyFileSync(source, test, constants.COPYFILE_EXCL);
  try {
    const output = execFileSync("cargo", ["test", "--locked", "-p", "rspack_watcher_testing",
      "--test", "pr17146_retarget_file", "--", "--nocapture"], {
      cwd, env: { ...process.env, CARGO_TARGET_DIR: path.join(cwd, "target", "pr17146") },
      stdio: ["ignore", "pipe", "inherit"], encoding: "utf8",
    });
    const observed = output.match(/observed old=(true|false) new=(true|false) fresh=(true|false)/);
    assert.ok(observed, output);
    console.log(label, sha, observed[0]);
    assert.deepEqual(observed.slice(1), label === "base" ? ["false", "false", "false"] : ["true", "false", "true"]);
  } finally {
    unlinkSync(test);
  }
}
