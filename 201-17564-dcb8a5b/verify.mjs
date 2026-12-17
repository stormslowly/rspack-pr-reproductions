import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { resolve } from "node:path";

assert.equal(process.platform, "linux");
const binaries = process.argv.slice(2);
assert.equal(binaries.length, 2, "pass merge-base and PR executables");
const expected = [
  "retarget=true edit_a=true edit_b=false",
  "retarget=false edit_a=false edit_b=true",
];

for (const [index, label] of ["base", "head"].entries()) {
  const result = execFileSync(resolve(binaries[index]), {
    encoding: "utf8",
    timeout: 25000,
  }).trim();
  console.log(label, result);
  assert.equal(result, expected[index]);
}
