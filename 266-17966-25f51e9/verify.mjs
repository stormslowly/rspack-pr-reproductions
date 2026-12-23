import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { resolve } from "node:path";

const [head] = process.argv.slice(2);
assert.equal(process.platform, "darwin", "macOS-only reproduction");
assert(head, "Usage: node verify.mjs <head-worktree>");

const output = execFileSync(resolve(head, "repro17966_empty_parent_fold"), [], {
  encoding: "utf8",
  timeout: 60000,
}).trim();
console.log(output);

const rows = Object.fromEntries(
  output.split("\n").map((line) => {
    const [label, rest] = line.split(": ");
    const fields = Object.fromEntries(rest.split(/\s+/).map((p) => p.split("=")));
    return [label, fields];
  }),
);

assert.equal(Number(rows.control_limit20.watched_count), 19);
assert.equal(rows.control_limit20.watched_root, "true");
assert.equal(rows.control_limit20.watched_root_parent, "false");
assert.equal(Number(rows.control_limit20.watched_parents), 12);
assert.equal(Number(rows.control_limit20.recursive_covered), 6);

assert.equal(Number(rows.bug_limit20.watched_count), 2);
assert.equal(rows.bug_limit20.watched_root, "true");
assert.equal(rows.bug_limit20.watched_root_parent, "true");
assert.equal(Number(rows.bug_limit20.watched_parents), 0);
assert.equal(Number(rows.bug_limit20.recursive_covered), 12);
