import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { resolve } from "node:path";

const [base, head] = process.argv.slice(2);
assert.equal(process.platform, "linux");
assert.notEqual(process.getuid(), 0, "Run as a non-root user");
assert(base && head && base !== head);
for (const mode of ["idle", "readable", "busy"]) {
  for (const tree of [base, head]) {
    const log = execFileSync(resolve(tree, "poll17965_pending"), [mode], {
      encoding: "utf8", timeout: 15000,
    });
    const lines = log.trim().split("\n");
    if (mode !== "idle") assert.equal(lines[0], "held " + String(tree === head), log);
    const register = lines.indexOf("register");
    const release = lines.indexOf("release");
    const present = lines.indexOf("present");
    const snap = lines.findIndex(s => s.startsWith("snapshot Some(Entry {"));
    assert(register >= 0 && register < release && release < present && present < snap, log);
    const events = lines.slice(0, snap).filter(s => /^(raw|remove|changed|deleted) /.test(s));
    console.log(mode, tree === base ? "base" : "head", events);
    if (tree === head && mode === "busy") {
      assert.deepEqual(lines.slice(register+1, release), [], log);
      assert.deepEqual(lines.slice(release+1, present), ["remove theme.js", "deleted theme.js"], log);
      assert.deepEqual(lines.slice(present+1, snap), ["raw theme.js", "changed theme.js"], log);
    } else {
      assert.equal(events.at(-1), "changed theme.js", log);
      assert(events.length >= 2 && events.slice(0,-1).every(s => s === "raw theme.js"), log);
    }
    assert.deepEqual(lines.slice(snap+1), ["delete", "remove theme.js", "deleted theme.js", "closed"], log);
  }
}
