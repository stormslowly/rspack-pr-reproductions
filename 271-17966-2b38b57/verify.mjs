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
assert.equal(gitHead(base), "3652b099e9fbd68bea7f7a306fa1b9e3b0ddc7f8");
assert.equal(gitHead(head), "2b38b57908abce20e82bfa37fb098fedff00991a");
assert.equal(gitHead(watchpack), "8ed656a7a3b880936fc16141c27379bcb68f3b37");

const exec = promisify(execFile);
async function run(tree, probe, n, expected) {
  const fold = probe === "fold17966";
  const { stdout } = await exec(
    resolve(tree, "target/fold17966/debug/examples", probe),
    [String(n)],
    { timeout: 40000 },
  );
  const line = stdout.trim();
  const events = JSON.parse(line.slice(line.indexOf(" ") + 1));
  const victim = fold ? "d0" : "index.js";
  const first = fold ? "d1" : "first.js";
  const second = fold ? "d2" : "second.js";
  console.log(tree === head ? "head" : "base", n, "→", fold ? n + 1 : 1, line);
  assert(!events.some((e) => e.startsWith("error:")), line);
  assert.equal(line.split(" ")[0], expected);
  for (const kind of ["deleted", "aggDeleted"]) {
    assert.equal(events.filter((e) => e === kind + ":" + victim).length,
      expected === "null" ? 1 : 0, line);
  }
  for (const kind of ["changed", "aggChanged"]) {
    assert(events.includes(kind + ":" + first), line);
    if (expected === "stale") assert(events.includes(kind + ":" + second), line);
  }
}

for (const [probe, script, n] of [
  ["fold17966", "../270-17966-b313158/watchpack.cjs", 19],
  ["narrow17966", "watchpack.cjs", 20],
]) {
  const { stdout } = await exec(
    process.execPath,
    [script, resolve(watchpack)],
    { timeout: 20000 },
  );
  console.log("Watchpack", probe, stdout.trim());
  await run(base, probe, n, "null");
  await run(head, probe, n - 1, "null");
  await run(head, probe, n, "stale");
}
