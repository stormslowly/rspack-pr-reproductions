import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { resolve } from "node:path";

assert.equal(process.platform, "linux");
const binaries = process.argv.slice(2);
assert.equal(binaries.length, 3, "pass merge-base, main and PR executables");

for (const [index, label] of ["merge-base", "main", "PR"].entries()) {
  for (const args of [[], ["--missing"]]) {
    const result = execFileSync(resolve(binaries[index]), args, {
      encoding: "utf8",
      timeout: 15000,
    }).trim();
    console.log(label, args.length ? "missing-to-file" : "retained", result);
    const expected = label !== "PR";
    assert.equal(result, `before=true after=${expected} edit=${expected} control=true`);
  }
}
