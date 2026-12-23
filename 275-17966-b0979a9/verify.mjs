import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { resolve } from "node:path";

const [base, head, wp] = process.argv.slice(2);
assert(base && head && wp, "node verify.mjs BASE HEAD WATCHPACK");
assert.equal(process.platform, "darwin");
const run = (command, args) =>
  execFileSync(command, args, { encoding: "utf8", timeout: 300000 }).trim();
for (const [tree, sha] of [
  [base, "3652b099e9fbd68bea7f7a306fa1b9e3b0ddc7f8"],
  [head, "b0979a9204a3e0fb4a88ec4017799e19693aa6ea"],
  [wp, "8ed656a7a3b880936fc16141c27379bcb68f3b37"],
]) {
  assert.equal(run("git", ["-C", tree, "rev-parse", "HEAD"]), sha);
}
process.env.SWAP_EXE = resolve(head, "target_swap17966");
console.log("Watchpack", run(process.execPath, ["watchpack.cjs", resolve(wp)]));
for (const [tree, n, expected] of [
  [base, 12, true],
  [head, 4, true],
  [head, 12, false],
]) {
  const [warm, replace, edit] = run(resolve(tree, "symlink_replace17966"), [
    String(n),
  ]).split("\n");
  const parse = (line) =>
    JSON.parse(line.slice(line.indexOf("["), line.lastIndexOf("]") + 1));
  const events = parse(edit);
  assert(parse(warm).includes("agg:/group/target/target_00/index.js"));
  assert(parse(replace).includes("aggRemove:/group/pkg/pkg_00/index.js"));
  assert(!parse(replace).some((e) => e.includes("/group/target/")));
  const [before, after] = edit.split(" ").slice(-2).map(Number);
  console.log(
    tree === head ? "head" : "base",
    n * 3,
    "paths",
    parse(replace).length,
    "replacement event records",
    events,
    before,
    after,
  );
  assert(![...parse(warm), ...events].some((e) => e.startsWith("error:")));
  const errors = parse(replace).filter((e) => e.startsWith("error:"));
  if (errors.length) console.log("errors during replacement", errors);
  assert(
    errors.every(
      (e) =>
        !expected &&
        e.includes("No path was found") &&
        e.includes("/group/pkg/pkg_"),
    ),
  );
  for (const kind of ["change", "agg"]) {
    assert(
      events.includes(
        kind + ":/group/top_" + String(n - 1).padStart(2, "0") + "/index.js",
      ),
    );
    assert.equal(
      events.includes(kind + ":/group/target/target_00/index.js"),
      expected,
    );
  }
  if (expected) assert(after > before);
  else assert.equal(after, before);
}
