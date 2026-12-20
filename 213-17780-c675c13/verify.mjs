import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { resolve } from "node:path";

const controls = [
  "legacy mask-sync removes=0 x=null",
  "legacy mask-async removes=0 x=null",
  "legacy demote removes=0 dirs=1",
  "legacy migrate removes=0 x=null",
];
const observed = [
  "graph mask-sync raw=0 deps=0 early=0 x=null watches=1",
  "graph mask-async raw=1 deps=1 early=1 x=null watches=1",
  "graph demote raw=0 deps=0 early=0 dirs=3 watches=3",
  "graph migrate raw=0 deps=0 early=0 x=timestamp watches=1",
];

for (const [i, side] of ["base", "head"].entries()) {
  const binary = resolve(process.argv[i + 2], "target/debug/examples/batch_" + side);
  const lines = execFileSync(binary, [], {encoding: "utf8", timeout: 15000}).trim().split("\n");
  console.log(side, lines.join("\n"));
  assert.deepEqual(lines, i ? controls.flatMap((line, index) => [line, observed[index]]) : controls);
}
