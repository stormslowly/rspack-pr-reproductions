import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { resolve } from "node:path";

assert.equal(process.platform, "linux");
const binaries = process.argv.slice(2);
assert.equal(binaries.length, 2, "pass merge-base and PR executables");

for (const [index, label] of ["merge-base", "PR"].entries()) {
  for (const args of [[], ["--missing"]]) {
    const result = execFileSync(resolve(binaries[index]), args, {
      encoding: "utf8",
      timeout: 15000,
    }).trim();
    console.log(label, args.length ? "dir-to-missing" : "retained", result);
    const expected = label !== "PR";
    assert.equal(
      result,
      `parent_watched=${expected} recreated=${expected} control=true`,
    );
  }
}
