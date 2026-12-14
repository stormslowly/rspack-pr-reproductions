import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

assert.equal(process.platform, "linux");
const binaries = process.argv.slice(2);
assert.equal(binaries.length, 2, "pass the base and head rearm_drops_attach_events executables");

const scratch = mkdtempSync(join(tmpdir(), "rspack-rearm-attach-drop-"));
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
  assert.match(results[0], /^REPORTED: .*\/project\/src$/);
  assert.match(results[1], /^MISSED: .*\/project\/src$/);
} finally {
  rmSync(scratch, { recursive: true, force: true });
}
