import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { resolve } from "node:path";

const binaries = process.argv.slice(2);
assert.equal(binaries.length, 2, "pass the base and head binaries");
for (const [index, binary] of binaries.entries()) {
  const result = execFileSync(resolve(binary), [], {
    encoding: "utf8",
    timeout: 15000,
  }).trim();
  console.log(index ? "head" : "base", result);
  assert.equal(result, index
    ? "entered snapshot=timeout close=timeout"
    : "entered snapshot=returned close=returned");
}
