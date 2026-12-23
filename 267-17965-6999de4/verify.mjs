import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { resolve } from "node:path";
import { promisify } from "node:util";
const run = promisify(execFile);
const [base, head] = process.argv.slice(2);
assert.equal(process.platform, "linux");
assert.notEqual(process.getuid(), 0, "Use a non-root user");
assert(base && head && base !== head);

async function check(tree, mode, source) {
  const {stdout: log} = await run(resolve(tree, "poll17965_changed"), [mode, source], {
    timeout: 15000,
  });
  const lines = log.trim().split("\n");
  const phase = (a, b) => {
    assert(lines.includes(a) && lines.indexOf(b) > lines.indexOf(a), log);
    return lines.slice(lines.indexOf(a) + 1, lines.indexOf(b));
  };
  const disk = lines.find(line => line.startsWith("disk "));
  const snapshot = lines.find(line => line.startsWith("snapshot Some(Entry"));
  const before = phase("register", "restore");
  const after = phase("restore", disk);
  const change = ["raw theme.js", "changed theme.js"];
  const removal = ["remove theme.js", "deleted theme.js"];
  console.log(tree === base ? "base" : "head", mode, source, {before, after});
  if (mode === "readable") {
    assert.deepEqual(before, change, log);
    assert.deepEqual(after, [], log);
  } else if (tree === base) {
    assert.deepEqual(before, removal, log);
    assert.deepEqual(after, [], log);
  } else {
    assert.deepEqual(before, [], log);
    assert.deepEqual(after, source === "poll" ? change : [], log);
  }
  assert.deepEqual(phase(disk, "edit"), [snapshot], log);
  assert(Math.abs(Number(disk.split(" ")[1]) - Number(snapshot.match(/timestamp: (\d+)/)?.[1])) <= 1, log);
  const edit = phase("edit", "delete");
  assert.equal(edit.at(-1), "changed theme.js", log);
  assert(edit.length >= 2 && edit.slice(0, -1).every(s => s === "raw theme.js"), log);
  assert.deepEqual(phase("delete", "closed"), removal, log);
  assert.equal(lines.at(-1), "closed", log);
}
for (const mode of ["readable", "denied"]) {
  await Promise.all([base, head].flatMap(tree => ["native", "poll"].map(source => check(tree, mode, source))));
}
