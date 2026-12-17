import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { resolve } from "node:path";

assert.equal(process.platform, "linux");
const binaries = process.argv.slice(2);
assert.equal(binaries.length, 2, "pass merge-base and PR executables");
const expected = [
  "retarget=true edit_v2=true edit_v1=false",
  "retarget=false edit_v2=false edit_v1=true",
];

for (const [index, label] of ["base", "head"].entries()) {
  const result = execFileSync(resolve(binaries[index]), {
    encoding: "utf8",
    timeout: 25000,
  }).trim();
  console.log(label, result);
  assert.equal(result, expected[index]);
}
