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
  [head, "ba2ccd1da0423cbf195713cacee14d6050b880f1"],
  [wp, "8ed656a7a3b880936fc16141c27379bcb68f3b37"],
]) {
  assert.equal(run("git", ["-C", tree, "rev-parse", "HEAD"]), sha);
}
process.env.SWAP_EXE = resolve(head, "swap_children17966");
function check(label, out, n, errorExpected) {
  const missing = Number(out.split(" ")[0]);
  const events = JSON.parse(out.slice(out.indexOf("[")));
  const errors = events.filter((e) => e.startsWith("error:"));
  const raw = events.filter((e) => e.startsWith("remove:"));
  const agg = events.filter((e) => e.startsWith("aggRemove:"));
  console.log(label, {
    missing,
    raw: raw.length,
    aggregated: agg.length,
    errors,
    control: events.includes("agg:/control/index.js"),
  });
  assert.equal(missing, n);
  assert(events.includes("agg:/control/index.js"));
  for (const kind of ["remove", "aggRemove"]) {
    const expected = Array.from(
      { length: n },
      (_, i) => kind + ":/pkg/d" + String(i).padStart(2, "0") + "/index.js",
    );
    assert.deepEqual(
      events.filter((e) => e.startsWith(kind + ":")).sort(),
      expected,
    );
  }
  if (errorExpected) {
    assert(
      errors.some(
        (e) => e.includes("No path was found") && e.includes("/pkg/d19"),
      ),
    );
  } else {
    assert.deepEqual(errors, []);
  }
}
check(
  "Watchpack",
  run(process.execPath, ["watchpack.cjs", resolve(wp)]),
  20,
  false,
);
for (const [tree, n, kind, expected] of [
  [base, 20, "link", false],
  [head, 4, "link", false],
  [head, 20, "dir", false],
  [head, 20, "link", true],
]) {
  check(
    [tree === base ? "base" : "head", n, kind].join(" "),
    run(resolve(tree, "missing_child17966"), [String(n), kind]),
    n,
    expected,
  );
}
