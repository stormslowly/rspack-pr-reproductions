import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { resolve } from "node:path";
import { promisify } from "node:util";

const run = promisify(execFile);
assert.ok(["darwin", "linux"].includes(process.platform));
const binaries = process.argv.slice(2);
assert.equal(binaries.length, 2, "pass base and head context_mode executables");

for (const [index, binary] of binaries.entries()) {
  for (const linked of [false, true]) {
    const { stdout } = await run(resolve(binary), linked ? [] : ["--no-link"], {
      timeout: 30000,
    });
    console.log(index ? "head" : "base", linked ? "linked" : "no-link", stdout.trim());
    const delivered = !index || !linked;
    assert.equal(stdout.trim(), `first=${delivered} second=${delivered} control=true`);
  }
}
