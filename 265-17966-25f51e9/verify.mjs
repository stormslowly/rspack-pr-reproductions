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

const baseOut = execFileSync(resolve(base, "repro17966_symlink_parent"), [], {
  encoding: "utf8",
  timeout: 180000,
}).trim();
const headOut = execFileSync(resolve(head, "repro17966_symlink_parent"), [], {
  encoding: "utf8",
  timeout: 60000,
}).trim();

console.log("base:", baseOut);
console.log("head:", headOut);

const baseRes = parse(baseOut);
const headRes = parse(headOut);

assert.equal(baseRes.before_present, "true");
assert.equal(baseRes.control_changed, "true");
assert.equal(baseRes.agg_deleted_alias, "true");
assert.equal(baseRes.raw_deleted_alias, "true");
assert.equal(baseRes.after_is_null, "true");

assert.equal(headRes.before_present, "true");
assert.equal(headRes.control_changed, "true");
assert.equal(headRes.agg_deleted_alias, "false");
assert.equal(headRes.raw_deleted_alias, "false");
assert.equal(headRes.after_is_null, "false");
