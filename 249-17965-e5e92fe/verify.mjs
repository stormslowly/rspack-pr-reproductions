import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { resolve } from "node:path";

const [base, head] = process.argv.slice(2);
assert.equal(process.platform, "linux");
assert(base && head && base !== head, "Pass both worktree paths");

for (const tree of [base, head]) {
  const log = execFileSync(resolve(tree, "poll17965_retained"), {
    encoding: "utf8",
    timeout: 15000,
  });
  const lines = log.trim().split("\n");
  const phase = (from, to) => {
    assert(lines.includes(from) && lines.indexOf(to) > lines.indexOf(from), log);
    return lines.slice(lines.indexOf(from) + 1, lines.indexOf(to));
  };
  const initial = phase("ready", "withdraw");
  assert.equal(initial.length, 1, log);
  const stamp = initial[0].match(/timestamp: (\d+)/)?.[1];
  assert(stamp, log);
  const idle = phase("withdraw", "edit");
  const events = idle.filter(line => !line.startsWith("snapshot "));
  const snapshots = idle.filter(line => line.startsWith("snapshot "));
  console.log(tree, { events, snapshots });
  assert.deepEqual(events, tree === head ? ["raw entry.js", "changed entry.js"] : [], log);
  assert.equal(snapshots.length, 2, log);
  assert.equal(snapshots[0], "snapshot Some(Null)", log);
  if (tree === head) {
    assert(snapshots[1].includes("timestamp: " + stamp + ","), log);
  } else {
    assert.equal(snapshots[1], snapshots[0], log);
  }
  for (const [from, to, path] of [
    ["edit", "unwatch", "entry.js"],
    ["marker", "closed", "marker.js"],
  ]) {
    const messages = phase(from, to);
    assert.equal(messages[0], "raw " + path, log);
    assert.equal(messages.at(-1), "changed " + path, log);
    assert(messages.slice(0, -1).every(line => line === "raw " + path), log);
  }
  assert.deepEqual(phase("unwatch", "marker"), [], log);
  assert.equal(lines.at(-1), "closed", log);
}
