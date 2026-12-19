import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { resolve } from "node:path";

const binaries = process.argv.slice(2);
assert.equal(binaries.length, 2, "pass the base and head binaries");
const expected = [
  'duplicate=false alias_change=false context_change=true',
  'duplicate=true alias_change=true context_change=true',
];

for (const [i, binary] of binaries.entries()) {
  const result = execFileSync(resolve(binary), [], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "inherit"],
    timeout: 15000,
  }).trim();
  console.log(i === 0 ? "base" : "head", result);
  assert.equal(result, expected[i]);
}
