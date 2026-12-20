import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { resolve } from "node:path";

const controls = [
  'legacy retain removes=[] dirs=["/out"]',
  'legacy switch removes=["/out"] dirs=["/out"]',
  'legacy plain removes=[] dirs=["/out"]',
  'legacy slash removes=[] dirs=["/out/"]',
  'legacy explicit removes=[] dirs=[""]',
  'legacy withdraw removes=[] dirs=[""]',
];
const graph = [
  'graph retain raw=[] deps=[] dirs=["/out"] watches=[""]',
  'graph switch raw=[] deps=[] dirs=["/out"] watches=[""]',
  'graph plain raw=[] deps=[] dirs=["/out"] watches=[""]',
  'graph slash raw=["/out/"] deps=["/out/"] dirs=["/out/"] watches=[""]',
  'graph explicit raw=[] deps=[] dirs=[""] watches=[""]',
  'graph withdraw raw=[] deps=[] dirs=["", "/skip", "/skip/mid", "/skip/mid/leaf"] watches=["", "/skip", "/skip/mid", "/skip/mid/leaf"]',
];

for (const [i, side] of ["base", "head"].entries()) {
  const binary = resolve(process.argv[i + 2], "target/debug/examples/contexts_" + side);
  const lines = execFileSync(binary, [], {encoding: "utf8", timeout: 15000}).trim().split("\n");
  console.log(side, lines.join("\n"));
  assert.deepEqual(lines, i ? controls.flatMap((line, j) => [line, graph[j]]) : controls);
}
