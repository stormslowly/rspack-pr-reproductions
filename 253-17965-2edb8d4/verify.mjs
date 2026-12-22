import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { resolve } from "node:path";

const [base, head] = process.argv.slice(2);
assert.equal(process.platform, "linux");
assert.notEqual(process.getuid(), 0, "Run as a non-root user");
assert(base && head && base !== head);

for (const delay of [0, 150]) {
  for (const tree of [base, head]) {
    const log = execFileSync(resolve(tree, "poll17965_recovery"), [String(delay)], {
      encoding: "utf8", timeout: 15000,
    });
    const lines = log.trim().split("\n");
    const completed = lines.find(line => line.startsWith("completed "));
    const phase = (a, b) => {
      assert(lines.includes(a) && lines.indexOf(b) > lines.indexOf(a), log);
      return lines.slice(lines.indexOf(a) + 1, lines.indexOf(b));
    };
    const changes = (path, events) => {
      assert.equal(events[0], "raw " + path, log);
      assert.equal(events.at(-1), "changed " + path, log);
      assert(events.slice(0, -1).every(line => line === "raw " + path), log);
    };
    const recovery = phase("restore", "edit");
    const edit = phase("edit", "marker");
    const released = phase("release", "second");
    console.log(tree, {delay, completed, recovery, edit, released});
    assert.deepEqual(phase("ready", "deny"), [], log);
    assert.deepEqual(phase("deny", "restore"), tree === head ? ["remove entry.js", "deleted entry.js"] : [], log);
    changes("marker.js", phase("marker", completed));
    changes("entry.js", phase("second", lines.find(line => line.startsWith("disk "))));
    if (tree === head && delay === 150) {
      assert(Number(completed.split(" ")[1]) >= 6, log);
      assert.deepEqual(recovery, [], log);
      assert.deepEqual(edit, [], log);
      changes("entry.js", released);
    } else {
      if (tree === head) changes("entry.js", recovery);
      else assert.deepEqual(recovery, [], log);
      changes("entry.js", edit);
      assert.deepEqual(released, [], log);
    }
    const disk = Number(log.match(/^disk (\d+)$/m)?.[1]);
    const observed = Number(log.match(/timestamp: (\d+)/)?.[1]);
    assert(Math.abs(disk - observed) <= 1, log);
    assert.equal(lines.at(-1), "closed", log);
  }
}
