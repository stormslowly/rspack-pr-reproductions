import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { resolve } from "node:path";

assert.equal(process.platform, "linux");
const binaries = process.argv.slice(2);
assert.equal(binaries.length, 2, "pass merge-base and PR executables");
const expected = [
  "switch=change edit_A=true second_edit=true",
  "switch=remove edit_A=false second_edit=false",
];

for (const [index, label] of ["base", "head"].entries()) {
  const result = execFileSync(resolve(binaries[index]), {
    encoding: "utf8",
    timeout: 20000,
  }).trim();
  console.log(label, result);
  assert.equal(result, expected[index]);
}
