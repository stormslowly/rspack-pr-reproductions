import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { resolve } from "node:path";

const [base, head, prior] = process.argv.slice(2);
assert.equal(process.platform, "linux");
assert(base && head && base !== head);
const trees = prior ? [base, prior, head] : [base, head];
for (const mode of ["keep", "promote"]) {
  for (const tree of trees) {
    const log = execFileSync(resolve(tree, "poll17965_promote"), [mode], {
      encoding: "utf8", timeout: 15000,
    });
    const lines = log.trim().split("\n");
    const register = lines.indexOf("register");
    const present = lines.indexOf("present");
    const snapshot = lines.findIndex(s => s.startsWith("snapshot Some(Entry {"));
    const edit = lines.indexOf("edit");
    const deletion = lines.indexOf("delete");
    assert(register >= 0 && register < present && present < snapshot, log);
    assert(snapshot + 1 === edit && edit < deletion, log);
    const early = lines.slice(register + 1, present);
    const initial = lines.slice(0, snapshot).filter(s => !["register", "present"].includes(s));
    console.log(mode, tree, {early, initial});
    const regression = tree === head && mode === "promote";
    if (regression) {
      assert.deepEqual(early, ["remove theme.js", "deleted theme.js"], log);
      assert.deepEqual(initial, [...early, "raw theme.js", "changed theme.js"], log);
    } else {
      assert.equal(initial.at(-1), "changed theme.js", log);
      assert(initial.length >= 2 && initial.slice(0, -1).every(s => s === "raw theme.js"), log);
    }
    const edits = lines.slice(edit + 1, deletion);
    assert.equal(edits.at(-1), "changed theme.js", log);
    assert(edits.length >= 2 && edits.slice(0,-1).every(s => s === "raw theme.js"), log);
    assert.deepEqual(lines.slice(deletion + 1), ["remove theme.js", "deleted theme.js", "closed"], log);
  }
}
