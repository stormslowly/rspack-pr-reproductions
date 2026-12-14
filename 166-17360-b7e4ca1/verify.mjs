import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

assert.equal(process.platform, "linux");
const binaries = process.argv.slice(2);
assert.equal(binaries.length, 2, "pass the base and head dangling_parent_watch executables");

const scratch = mkdtempSync(join(tmpdir(), "rspack-dangling-parent-"));
try {
  const results = binaries.map((binary, i) => {
    const side = ["base", "head"][i];
    const root = join(scratch, side);
    mkdirSync(root);
    const out = execFileSync(resolve(binary), [root], {
      encoding: "utf8",
      timeout: 30_000,
    }).trim();
    console.log(`${side}: ${out}`);
    return out;
  });
  assert.equal(results[0], "OK");
  assert.match(results[1], /^ERROR: No path was found\. about \[".*outer\/sub2\/link"\]$/);
} finally {
  rmSync(scratch, { recursive: true, force: true });
}
