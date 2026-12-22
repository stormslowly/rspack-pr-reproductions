import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { resolve } from "node:path";

const [base, head] = process.argv.slice(2);
assert.equal(process.platform, "linux");
assert.notEqual(process.getuid(), 0, "Use an unprivileged user");

for (const tree of [base, head]) {
  const log = execFileSync(resolve(tree, "poll17965_access"), {
    encoding: "utf8",
    timeout: 15000,
  });
  const lines = log.trim().split("\n");
  const phase = (a, b) => {
    assert(lines.includes(a) && lines.indexOf(b) > lines.indexOf(a), log);
    return lines.slice(lines.indexOf(a) + 1, lines.indexOf(b));
  };
  const denied = phase("deny", "restore");
  const edited = phase("edit", "marker");
  console.log(tree, { denied, edited });
  assert.deepEqual(phase("ready", "deny"), [], log);
  assert.deepEqual(phase("restore", "edit"), [], log);
  assert.deepEqual(denied, tree === head ? ["remove entry.js", "deleted entry.js"] : [], log);
  if (tree === head) {
    assert.deepEqual(edited, [], log);
  } else {
    assert.equal(edited[0], "raw entry.js", log);
    assert(edited.includes("changed entry.js"), log);
  }
  const marker = phase("marker", "closed");
  assert.equal(marker[0], "raw marker.js", log);
  assert(marker.includes("changed marker.js"), log);
  assert(!marker.some(line => line.endsWith(" entry.js")), log);
  const disk = Number(log.match(/^disk (\d+)$/m)?.[1]);
  const observed = Number(log.match(/timestamp: (\d+)/)?.[1]);
  assert(Math.abs(disk - observed) <= 1, log);
  assert.equal(lines.at(-1), "closed", log);
}
