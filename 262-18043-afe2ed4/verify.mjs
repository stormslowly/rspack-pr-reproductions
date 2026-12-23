import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { resolve } from "node:path";

const [base, head] = process.argv.slice(2);
assert(base && head && base !== head);
for (const mode of ["single", "pair"]) {
  for (const tree of [base, head]) {
    const output = execFileSync(resolve(tree, "target/debug/examples/promote18043"), [mode], {
      encoding: "utf8", timeout: 10000,
    }).trim().split("\n");
    console.log(mode, tree === base ? "base" : "head", output);
    const removed = tree === base ? ["promoted.js"] : [];
    if (mode === "pair") removed.push("fresh.js");
    const events = removed.map(p => "remove " + p);
    if (removed.length) events.push("batch changed={} removed=" + removed.sort().join(","));
    assert.deepEqual(output, ["register", ...events, "snapshot null", "closed"]);
  }
}
