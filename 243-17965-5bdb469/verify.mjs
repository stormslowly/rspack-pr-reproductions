import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { resolve } from "node:path";

const [base, head] = process.argv.slice(2);
assert.equal(process.platform, "linux");
for (const mode of ["idle", "future"]) {
  for (const tree of [base, head]) {
    const log = execFileSync(resolve(tree, "poll17965_idle"), [mode], {
      encoding: "utf8",
      timeout: 15000,
    });
    const lines = log.trim().split("\n");
    const index = lines.indexOf("marker");
    assert(index > lines.indexOf("ready") && lines.includes("ready"), log);
    assert.equal(lines.at(-1), "closed", log);
    assert(lines.indexOf("raw marker.js") > index, log);
    assert(lines.indexOf("changed marker.js") > lines.indexOf("raw marker.js"), log);
    assert(!lines.some(line => /^(remove|deleted) /.test(line)), log);
    const events = lines.slice(0, index).filter(line => line.endsWith(" src"));
    const raw = events.filter(line => line === "raw src").length;
    const changed = events.filter(line => line === "changed src").length;
    console.log(mode, tree, { raw, changed });
    if (mode === "future" && tree === head) {
      assert(raw >= 3 && changed >= 3, log);
    } else {
      const n = mode === "idle" && tree === base ? 0 : 1;
      assert.deepEqual(events, n ? ["raw src", "changed src"] : [], log);
      assert(!lines.slice(index).some(line => line.endsWith(" src")), log);
    }
  }
}
