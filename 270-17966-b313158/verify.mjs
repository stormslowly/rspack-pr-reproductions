import assert from "node:assert/strict";
import { execFile, execFileSync } from "node:child_process";
import { resolve } from "node:path";
import { promisify } from "node:util";

const [base, head, watchpack] = process.argv.slice(2);
assert.equal(process.platform, "darwin");
assert(base && head && watchpack, "node verify.mjs BASE HEAD WATCHPACK");
const gitHead = (dir) =>
  execFileSync("git", ["-C", dir, "rev-parse", "HEAD"], {
    encoding: "utf8",
  }).trim();
assert.equal(gitHead(base), "8192bfbb6ff80599460a7b8fab261951f139fff9");
assert.equal(gitHead(head), "b313158ba906194642be973c68398efc2e69a14e");
assert.equal(gitHead(watchpack), "8ed656a7a3b880936fc16141c27379bcb68f3b37");

const exec = promisify(execFile);
async function run(tree, n) {
  const { stdout } = await exec(
    resolve(tree, "target/fold17966/debug/examples/fold17966"),
    [String(n)],
    { timeout: 30000 },
  );
  const line = stdout.trim();
  const events = JSON.parse(line.slice(line.indexOf(" ") + 1));
  assert(!events.some((e) => e.startsWith("error:")), line);
  assert(
    events.includes("changed:d1") && events.includes("aggChanged:d1"),
    line,
  );
  console.log(tree === head ? "head" : "base", n, "→", n + 1, line);
  if (line.startsWith("stale ")) {
    assert(
      !events.includes("deleted:d0") && !events.includes("aggDeleted:d0"),
      line,
    );
    assert(
      events.includes("changed:d2") && events.includes("aggChanged:d2"),
      line,
    );

    return 1;
  }
  assert(line.startsWith("null "), line);
  assert(
    events.includes("deleted:d0") && events.includes("aggDeleted:d0"),
    line,
  );
  return 0;
}
const { stdout } = await exec(
  process.execPath,
  ["watchpack.cjs", resolve(watchpack)],
  { timeout: 20000 },
);
console.log("Watchpack", stdout.trim());

const [original, belowLimit, folded] = await Promise.all([
  run(base, 19),
  run(head, 18),
  run(head, 19),
]);
assert.equal(original, 0);
assert.equal(belowLimit, 0);
assert.equal(folded, 1, "No lost deletion observed on the folded plan");
