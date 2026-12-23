import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { resolve } from "node:path";

const [base, head] = process.argv.slice(2);
assert(base && head && base !== head);
for (const mode of ["direct", "overlap"]) {
  for (const tree of [base, head]) {
    const output = execFileSync(resolve(tree, "target/debug/examples/overlap18043"), [mode], {
      encoding: "utf8", timeout: 10000,
    }).trim().split("\n");
    const edit = output.indexOf("edit");
    assert(edit > 0 && output[0] === "finish scan" && output.at(-1) === "closed", output);
    const before = output.slice(1, edit);
    const after = output.slice(edit + 1, -1);
    console.log(mode, tree === base ? "base" : "head", { before, after });
    const change = "change theme.js";
    const batch = "batch changed=1 removed=";
    assert.deepEqual(before, mode === "overlap" && tree === head ? [change, batch] : []);
    assert(after.length >= 2 && after.at(-1) === batch);
    assert(after.slice(0, -1).every(event => event === change));
  }
}
