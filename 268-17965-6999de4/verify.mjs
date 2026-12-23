import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { resolve } from "node:path";
import { promisify } from "node:util";

const run = promisify(execFile);
const [base, head] = process.argv.slice(2);
assert.equal(process.platform, "linux");
assert(base && head && resolve(base) !== resolve(head));

async function check(tree, mode, source) {
  const { stdout } = await run(resolve(tree, "poll17965_fast"), [mode, source], {
    timeout: 15000,
  });
  const lines = stdout.trim().split("\n");
  const snapshot = lines.indexOf("snapshot Some(Null)");
  const deletion = lines.indexOf("delete");
  assert.equal(lines[0], "register", stdout);
  assert(snapshot > 0 && deletion > snapshot, stdout);
  const missing = lines.slice(1, snapshot);
  console.log(tree === base ? "base" : "head", mode, source, missing);
  const lost = tree === head && mode === "fast" && source === "poll";
  const removed = ["remove theme.js", "deleted theme.js"];
  assert.deepEqual(missing, lost ? [] : removed, stdout);
  assert.equal(lines[snapshot + 1], "recreate", stdout);
  const recreated = lines.slice(snapshot + 2, deletion);
  assert.equal(recreated.at(-1), "changed theme.js", stdout);
  assert(recreated.length >= 2 && recreated.slice(0, -1).every(line => line === "raw theme.js"), stdout);
  assert.deepEqual(lines.slice(deletion + 1), [...removed, "closed"], stdout);
}
await Promise.all([base, head].flatMap(tree =>
  ["fast", "slow"].flatMap(mode => ["native", "poll"].map(source => check(tree, mode, source)))
));
