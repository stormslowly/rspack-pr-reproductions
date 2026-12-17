import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { resolve } from "node:path";

assert.equal(process.platform, "darwin");
const binaries = process.argv.slice(2);
assert.equal(binaries.length, 2, "pass merge-base and PR executables");
for (const [index, binary] of binaries.entries()) {
  const output = execFileSync(resolve(binary), { encoding: "utf8", timeout: 20000 }).trim();
  console.log(index ? "head" : "base", output);
  const reported = index === 1;
  assert.equal(output, `ignored_snapshot=false output_raw=${reported} output_aggregate=${reported} control=true`);
}
