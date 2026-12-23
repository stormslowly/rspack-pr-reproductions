import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { resolve } from "node:path";

const [base, head, wp] = process.argv.slice(2);
assert(base && head && wp, "node verify.mjs BASE HEAD WATCHPACK");
assert.equal(process.platform, "darwin");
const run = (command, args) =>
  execFileSync(command, args, { encoding: "utf8", timeout: 60000 }).trim();
for (const [tree, sha] of [
  [base, "3652b099e9fbd68bea7f7a306fa1b9e3b0ddc7f8"],
  [head, "2b38b57908abce20e82bfa37fb098fedff00991a"],
  [wp, "8ed656a7a3b880936fc16141c27379bcb68f3b37"],
]) {
  assert.equal(run("git", ["-C", tree, "rev-parse", "HEAD"]), sha);
}
console.log("Watchpack", run(process.execPath, ["watchpack.cjs", resolve(wp)]));
for (const [tree, n, expected] of [
  [base, 12, true],
  [head, 4, true],
  [head, 12, false],
]) {
  const [rename, edit] = run(resolve(tree, "rename_case17966"), [
    String(n),
  ]).split("\n");
  const parse = (line) =>
    JSON.parse(line.slice(line.indexOf("["), line.lastIndexOf("]") + 1));
  const events = parse(edit);
  const [before, after] = edit.split(" ").slice(-2).map(Number);
  console.log(
    tree === head ? "head" : "base",
    n * 3,
    "paths",
    parse(rename).length,
    "rename event records",
    events,
    before,
    after,
  );
  assert(![...parse(rename), ...events].some((e) => e.startsWith("error:")));
  for (const kind of ["change", "agg"]) {
    assert(
      events.includes(
        kind + ":/group/top_" + String(n - 1).padStart(2, "0") + "/index.js",
      ),
    );
    assert.equal(
      events.includes(kind + ":/group/mid_a/sub_00/index.js"),
      expected,
    );
  }
  if (expected) assert(after > before);
  else assert.equal(after, before);
}
