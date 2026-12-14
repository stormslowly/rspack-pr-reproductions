import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { resolve } from "node:path";

assert.equal(process.platform, "linux");
const binaries = process.argv.slice(2);
assert.equal(binaries.length, 2, "pass the base and head context_alias executables");

for (const [index, binary] of binaries.entries()) {
  const result = execFileSync(resolve(binary), { encoding: "utf8", timeout: 15000 }).trim();
  console.log(index === 0 ? "base" : "head", result);
  assert.equal(result, `before=true added=true after=${index === 0} control=true rewatch=${index === 0}`);
}
