import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { resolve } from "node:path";

const binaries = process.argv.slice(2);
assert.equal(binaries.length, 2, "pass the base and head binaries");
for (const [index, path] of binaries.entries()) {
  const output = execFileSync(resolve(path), [], { encoding: "utf8", timeout: 25000 }).trim();
  console.log(index ? "head" : "base", output);
  const event = index ? "remove" : "change";
  assert.equal(output, `entry.js raw=["${event}"] aggregate=changed present=true timestamp=true`);
}
