import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { resolve } from "node:path";

assert.equal(process.platform, "linux");
const binaries = process.argv.slice(2);
assert.equal(
  binaries.length,
  2,
  "pass the base and head unignored_search_only executables",
);

for (const [index, binary] of binaries.entries()) {
  for (const restricted of [false, true]) {
    const output = execFileSync(resolve(binary), restricted ? ["--search-only"] : [], {
      encoding: "utf8",
      timeout: 15000,
      stdio: ["ignore", "pipe", "inherit"],
    }).trim();
    const failure = index === 1 && restricted;
    console.log(index ? "head" : "base", restricted ? "search-only" : "readable", output);
    assert.equal(
      output,
      `round=1 changed=true errors=0\nround=2 changed=${!failure} errors=${Number(failure)}`,
    );
  }
}
