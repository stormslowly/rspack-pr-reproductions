import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { resolve } from "node:path";

const controls = [
  "legacy exact raw=[] deps=[] context=false null=true",
  "legacy cold raw=[Remove] deps=[Remove] context=false null=true",
  "legacy warm raw=[Remove] deps=[Remove] context=false null=true",
  "legacy alone raw=[Remove] deps=[Remove] context=false null=true",
  "legacy gap raw=[] deps=[Change] context=true null=true",
];
const graph = [
  "graph exact raw=[] deps=[] context=false null=true",
  "graph cold raw=[] deps=[] context=false null=true",
  "graph warm raw=[] deps=[] context=false null=true",
  "graph alone raw=[Remove] deps=[Remove] context=false null=true",
  "graph gap raw=[] deps=[] context=false null=true",
];

for (const [i, side] of ["base", "head"].entries()) {
  const binary = resolve(process.argv[i + 2], "target/debug/examples/routing_" + side);
  const lines = execFileSync(binary, [], { encoding: "utf8", timeout: 15000 }).trim().split("\n");
  console.log(side, lines.join("\n"));
  assert.deepEqual(lines, i ? controls.flatMap((line, j) => [line, graph[j]]) : controls);
}
