import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { resolve } from "node:path";

assert.equal(process.platform, "darwin");
const binaries = process.argv.slice(2);
assert.equal(binaries.length, 2, "pass merge-base and PR executables");
for (const [index, binary] of binaries.entries()) {
  for (const count of [19, 20]) {
    const output = execFileSync("/bin/bash", [
      "-c", 'ulimit -n 256 && exec "$1" "$2"', "watch-case", resolve(binary), String(count),
    ], { encoding: "utf8", timeout: 20000 }).trim();
    console.log(index ? "head" : "base", output);
    const reported = index === 0 || count === 19;
    assert.equal(output, `links=${count} config_raw=${reported} config_aggregate=${reported} control=true`);
  }
}
