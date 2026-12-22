import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { resolve } from "node:path";

const [base, head] = process.argv.slice(2);
assert.equal(process.platform, "linux");
assert(base && head && base !== head);
const median = values => [...values].sort((a, b) => a - b)[1];
const ratios = [];
for (const count of [4000, 8000, 16000]) {
  const samples = new Map([[base, []], [head, []]]);
  for (let round = 0; round < 3; round++) {
    for (const tree of round % 2 ? [head, base] : [base, head]) {
      const elapsed = Number(execFileSync(resolve(tree, "poll17965_scale"), [String(count)], {
        encoding: "utf8",
        timeout: 90000,
      }));
      assert(elapsed > 0);
      samples.get(tree).push(elapsed);
      console.log(count, tree === base ? "base" : "head", elapsed);
    }
  }
  const before = median(samples.get(base));
  const after = median(samples.get(head));
  ratios.push(after / before);
  console.log({count, baseMs: before, headMs: after, ratio: after / before});
}
assert(ratios.at(-1) > 1.25, "Large-batch slowdown did not reproduce on this host");
