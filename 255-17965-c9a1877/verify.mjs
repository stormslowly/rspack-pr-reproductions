import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { resolve } from "node:path";

const [base, head] = process.argv.slice(2);
assert.equal(process.platform, "linux");
assert(base && head && base !== head);
for (const mode of ["idle", "busy", "between"]) {
  for (const tree of [base, head]) {
    const log = execFileSync(resolve(tree, "poll17965_attach"), [mode], {
      encoding: "utf8", timeout: 15000,
    });
    const lines = log.trim().split("\n");
    const phase = (a, b) => {
      assert(lines.includes(a) && lines.indexOf(b) > lines.indexOf(a), log);
      return lines.slice(lines.indexOf(a) + 1, lines.indexOf(b));
    };
    const before = ["snapshot None"];
    if (mode === "busy") before.push("held " + String(tree === head));
    assert.deepEqual(lines.slice(0, lines.indexOf("attach")), before, log);
    const events = phase("attach", "snapshot Some(Null)");
    console.log(mode, tree === head ? "head" : "base", events);
    const missed = tree === head && mode !== "idle";
    assert.deepEqual(events, missed ? [] : ["remove theme.js", "deleted theme.js"], log);
    assert.deepEqual(phase("snapshot Some(Null)", "recreate"), [], log);
    for (const [a, b, name] of [
      ["recreate", "control", "theme.js"], ["control", "closed", "marker.js"],
    ]) {
      const changes = phase(a, b);
      assert.equal(changes[0], "raw " + name, log);
      assert.equal(changes.at(-1), "changed " + name, log);
      assert(changes.slice(0,-1).every(line => line === "raw " + name), log);
    }
    assert.equal(lines.at(-1), "closed", log);
  }
}
