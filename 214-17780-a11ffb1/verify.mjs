import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { resolve } from "node:path";

const legacy = "legacy events=[Change] present=true";
const graph = "graph raw=[Remove] deps=[Remove] present=true exists=false watched=true scanning=false";

for (const [i, side] of ["base", "head"].entries()) {
  const bin = resolve(process.argv[i + 2], "target/debug/examples/recover_" + side);
  const result = execFileSync(bin, [], { encoding: "utf8", timeout: 15000 }).trim();
  console.log(side, result);
  assert.equal(result, i ? [legacy, graph].join("\n") : legacy);
}
