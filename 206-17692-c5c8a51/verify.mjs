import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { resolve } from "node:path";

const binaries = process.argv.slice(2);
assert.equal(binaries.length, 2, "pass the base and head binaries");
for (const [index, binary] of binaries.entries()) {
  const result = execFileSync(resolve(binary), [], {
    encoding: "utf8",
    timeout: 25000,
  }).trim();
  console.log(index ? "head" : "base", result);
  const found = index === 0;
  assert.equal(result, `sub_b_ts=${found} sub_after_raw=${found} sub_after_ts=${found}`);
}
