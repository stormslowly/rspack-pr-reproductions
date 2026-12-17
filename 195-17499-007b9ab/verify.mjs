import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { resolve } from "node:path";

assert.equal(process.platform, "darwin");
const binaries = process.argv.slice(2);
assert.equal(binaries.length, 2, "pass merge-base and PR executables");
for (const [index, binary] of binaries.entries()) {
  for (const [limit, count] of [[256, 19], [256, 20], [512, 20]]) {
    const output = execFileSync("/bin/bash", [
      "-c", 'ulimit -n "$1" && exec "$2" "$3"', "watch-case",
      String(limit), resolve(binary), String(count),
    ], { encoding: "utf8", timeout: 20000 }).trim();
    console.log(index ? "head" : "base", "limit=" + limit, output);
    const fails = index === 1 && limit === 256 && count === 20;
    assert.equal(output, `links=${count} second=${fails ? "MaxFilesWatch" : "changed"}`);
  }
}
