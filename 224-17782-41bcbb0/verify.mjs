import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
const run = promisify(execFile);
const [base, head, wp] = process.argv.slice(2);
assert.equal(process.platform, "linux");
const reference = fileURLToPath(new URL("./reference.cjs", import.meta.url));
async function check(mode, index) {
  const [cmd, args] =
    index === 0
      ? [process.execPath, [reference, wp, mode]]
      : [resolve(index === 1 ? base : head, "replace17782"), [mode]];
  const { stdout } = await run(cmd, args, { timeout: 12000 });
  const lines = stdout.trim().split("\n");
  const start = lines.indexOf("trigger"),
    end = lines.indexOf("marker");
  assert(start > 0 && end > start, stdout);
  assert(lines.slice(0, start).includes("changed config"), stdout);
  assert(lines.slice(end + 1).includes("changed ready.js"), stdout);
  if (index !== 0) assert.equal(lines.at(-1), "pending ({}, {})", stdout);
  const events = lines.slice(start + 1, end);
  const snapshot = events.pop();
  const fromDir = mode.startsWith("dir");
  if (index === 0)
    assert.match(snapshot, fromDir ? /timestamp/ : /^snapshot \{\}$/, stdout);
  else
    assert.match(
      snapshot,
      fromDir ? /^snapshot Entry / : /^snapshot ExistenceOnlyTimeEntry$/,
      stdout,
    );
  if (index === 2 && !mode.endsWith("slow")) {
    assert.deepEqual(events, ["remove config", "deleted config"], stdout);
  } else {
    assert.equal(events.at(-1), "changed config", stdout);
    assert.equal(events.at(-2), "raw config", stdout);
    assert(
      events
        .slice(0, -2)
        .every((x) => x === "remove config" || x === "raw config"),
      stdout,
    );
    if (index === 0 || mode.endsWith("slow"))
      assert.equal(events[0], "remove config", stdout);
  }
  return events.join(", ");
}
console.log("mode | Watchpack | base | head");
for (const mode of ["dir", "file", "dir-slow", "file-slow"]) {
  console.log(
    mode,
    "|",
    (await Promise.all([0, 1, 2].map((i) => check(mode, i)))).join(" | "),
  );
}
