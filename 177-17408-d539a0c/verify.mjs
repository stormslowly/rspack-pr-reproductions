import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { resolve } from "node:path";

assert.equal(process.platform, "linux");
const binaries = process.argv.slice(2);
assert.equal(binaries.length, 2, "pass merge-base and PR executables");

for (const [index, label] of ["merge-base", "PR"].entries()) {
  const result = execFileSync(resolve(binaries[index]), {
    encoding: "utf8",
    timeout: 15000,
  }).trim();
  console.log(label, result);
  const expected = label !== "PR";
  assert.equal(
    result,
    `parent_watched=${expected} edit=${expected} control=true`,
  );
}
