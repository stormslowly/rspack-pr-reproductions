import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

for (const [i, side] of ["base", "head"].entries()) {
  const binding = resolve(process.argv[i + 2], "target/debug/pr17781.node");
  const result = JSON.parse(
    execFileSync(
      process.execPath,
      [fileURLToPath(new URL("./failure.mjs", import.meta.url)), binding],
      { encoding: "utf8", timeout: 25000 },
    ),
  );
  console.log(side, JSON.stringify(result));
  const { retained, retry, quiet, during } = result;
  for (const trial of [retained, retry, quiet])
    assert.deepEqual(trial.logs[1], ["EACCES"]);
  assert.deepEqual(quiet.logs[0], []);
  assert.deepEqual(quiet.pending, []);
  if (side === "base") {
    assert(retained.logs[0].includes("raw-change:keep.js"));
    assert(retained.logs[0].includes("change:keep.js"));
    assert.deepEqual(retained.pending, []);
    assert.deepEqual(retry.logs[2], ["EACCES"]);
    assert.deepEqual(during.logs[1], ["EACCES"]);
    assert.deepEqual(during.pending, ["keep.js"]);
  } else {
    assert.deepEqual(retained.logs[0], []);
    assert.deepEqual(retained.pending, ["keep.js"]);
    assert.deepEqual(retry.logs[2], []);
    assert.equal(during.logs[1][0], "EACCES");
    assert(during.logs[1].includes("raw-change:config.js"));
    assert(during.logs[1].includes("change:config.js"));
  }
}
