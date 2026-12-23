import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { resolve } from "node:path";
import { promisify } from "node:util";

const run = promisify(execFile);
const [base, head, watchpack] = process.argv.slice(2);
assert.equal(process.platform, "linux");
assert(base && head && watchpack && resolve(base) !== resolve(head));
const remove = ["remove theme.js", "deleted theme.js"];
const change = ["raw theme.js", "changed theme.js"];
const timeout = 20000;

async function probe(tree, poll, mode) {
  const { stdout } = await run(resolve(tree, "poll17965_linktime"),
    [poll ? "poll" : "native", mode], { timeout });
  const lines = stdout.trim().split("\n");
  const timestamps = lines.filter(l => l.startsWith("snapshot ")).map(l =>
    Number(l.match(/timestamp: (\d+)/)[1]));
  assert.equal(timestamps.length, 2, stdout);
  assert.equal(timestamps[0], 1600000000000, stdout);
  assert.equal(lines[1], "start", stdout);
  const end = lines.indexOf("delete");
  assert(lines[end - 1].startsWith("snapshot "), stdout);
  assert.deepEqual(lines.slice(end + 1), [...remove, "closed"], stdout);
  const observed = lines.slice(2, end - 1);
  const usePoll = tree === head && poll;
  assert.deepEqual(observed, usePoll ? (mode === "edit" ? change : [])
    : (mode === "swap" ? [...remove, ...change] : []), stdout);
  assert.equal(timestamps[1] !== timestamps[0], usePoll && mode === "edit");
  console.log(tree === head ? "head" : "base", poll ? "poll" : "native", mode, observed);
}

async function reference() {
  const {stdout} = await run(process.execPath, ["watchpack.cjs", resolve(watchpack)], {timeout});
  const records = stdout.trim().split("\n").map(l => JSON.parse(l));
  assert.equal(records.length, 6);
  for (const {poll, mode, observed, control, prev, after} of records) {
    assert.deepEqual(control, remove);
    assert.equal(prev === after, mode === "edit");
    assert.deepEqual(observed, mode === "edit" ? [] :
      (mode === "swap" && !poll ? [...remove, ...change] : change));
    console.log("Watchpack", poll ? "poll" : "native", mode, observed);
  }
}

await Promise.all([reference(), ...[base, head].flatMap(tree =>
  [true,false].flatMap(poll => ["swap","edit","atomic"].map(mode => probe(tree,poll,mode)))
)]);
