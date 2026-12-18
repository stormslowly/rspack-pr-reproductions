import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { resolve } from "node:path";

const binaries = process.argv.slice(2);
assert.equal(binaries.length, 2, "pass the base and head binaries");
for (const [index, binary] of binaries.entries()) {
  const output = execFileSync(resolve(binary), [], {
    encoding: "utf8",
    timeout: 20000,
  }).trim();
  console.log(index ? "head" : "base", output);
  const expected = index === 0;
  assert.equal(output, `mkdir=true chmod=true marker=true child_event=${expected} child_timestamp=${expected}`);
}
