import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { resolve } from "node:path";
import { promisify } from "node:util";

assert.equal(process.platform, "darwin");
const binaries = process.argv.slice(2);
assert.equal(binaries.length, 2, "pass merge-base and PR executables");
const run = promisify(execFile);
await Promise.all(binaries.flatMap((binary, index) =>
  ["early", "late"].map(async (mode) => {
    const { stdout } = await run(resolve(binary), [mode], { timeout: 45000 });
    const reported = index === 1 && mode === "late";
    const lines = stdout.trim().split("\n");
    console.log(index ? "head" : "base", mode, ...lines);
    assert.deepEqual(lines, [1, 2].map(i =>
      `cycle=${i} old_raw=${reported} old_aggregate=${reported} live=true`
    ));
  })
));
