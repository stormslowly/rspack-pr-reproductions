import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { resolve } from "node:path";

assert.equal(process.platform, "linux");
const binaries = process.argv.slice(2);
assert.equal(binaries.length, 2, "pass merge-base and PR executables");

for (const mode of ["directory", "leaf"]) {
  for (const [index, label] of ["base", "head"].entries()) {
    const result = execFileSync(resolve(binaries[index]), [mode], {
      encoding: "utf8",
      timeout: 20000,
    }).trim();
    console.log(mode, label, result);
    assert.equal(result, index === 0
      ? "create_A=true edit_A=true edit_B=false"
      : "create_A=false edit_A=false edit_B=true");
  }
}
