import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

assert.equal(process.platform, "linux");
const binaries = process.argv.slice(2);
assert.equal(binaries.length, 2, "pass the base and head parent_watch executables");
const scratch = mkdtempSync(join(tmpdir(), "rspack-parent-watch-"));
try {
  const results = binaries.map((binary, i) => {
    const side = ["base", "head"][i];
    const root = join(scratch, side);
    mkdirSync(root);
    const trace = join(scratch, side + ".strace");
    execFileSync("strace", ["-f", "-e", "trace=inotify_add_watch", "-o", trace,
      resolve(binary), root], { stdio: "inherit", timeout: 120_000 });
    const calls = readFileSync(trace, "utf8").split("\n");
    const sentinel = join(root, "project/existing-0");
    const count = calls.filter(line => line.includes("inotify_add_watch(") &&
      line.includes(JSON.stringify(sentinel))).length;
    console.log(side, "inotify_add_watch on untouched existing-0:", count);
    return count;
  });
  assert.equal(results[0], 1);
  assert.ok(results[1] >= 33, "expected at least one redundant traversal per missing sibling");
} finally {
  rmSync(scratch, { recursive: true, force: true });
}
