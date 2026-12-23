import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { resolve } from "node:path";

const [base, head] = process.argv.slice(2);
assert.equal(process.platform, "darwin", "macOS-only reproduction");
assert(base && head && base !== head, "Usage: node verify.mjs <base-worktree> <head-worktree>");

function parse(output) {
  return Object.fromEntries(
    output
      .trim()
      .split(/\s+/)
      .map((pair) => pair.split("=")),
  );
}

const baseOut = execFileSync(resolve(base, "repro17966_ancestor_rename"), [], {
  encoding: "utf8",
  timeout: 180000,
}).trim();
const headOut = execFileSync(resolve(head, "repro17966_ancestor_rename"), [], {
  encoding: "utf8",
  timeout: 60000,
}).trim();

console.log("base:", baseOut);
console.log("head:", headOut);

const baseRes = parse(baseOut);
const headRes = parse(headOut);

assert.equal(baseRes.before_entry, "true");
assert.equal(baseRes.control_changed, "true");
assert.equal(Number(baseRes.agg_deleted), 12);
assert.equal(Number(baseRes.raw_deleted), 12);
assert.equal(baseRes.after_is_null, "true");

assert.equal(headRes.before_entry, "true");
assert.equal(headRes.control_changed, "true");
assert.equal(Number(headRes.agg_deleted), 0);
assert.equal(Number(headRes.raw_deleted), 0);
assert.equal(headRes.after_is_null, "false");
