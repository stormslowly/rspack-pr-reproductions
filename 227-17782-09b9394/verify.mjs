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
      : [resolve(index === 1 ? base : head, "moved17782"), [mode]];
  const { stdout } = await run(cmd, args, { timeout: 12000 });
  const lines = stdout.trim().split("\n");
  const start = lines.indexOf("trigger"),
    end = lines.indexOf("edit");
  assert(start >= 0 && end > start, stdout);
  assert(!lines.some((x) => x.startsWith("error ")), stdout);
  const entries = lines.slice(start + 1, end);
  const snapshot = entries.pop();
  assert.match(snapshot, /^snapshot .*timestamp/, stdout);
  assert(entries.includes("changed src"), stdout);
  assert(!entries.includes("deleted src"), stdout);
  const reported = entries.includes("raw leaf.js");
  assert.equal(reported, index !== 2 || mode.endsWith("recent"), stdout);
  const tail = lines.slice(end + 1);
  if (index !== 0) assert.equal(tail.at(-1), "pending ({}, {})", stdout);
  if (index !== 1 || !mode.startsWith("replace")) {
    assert(tail.includes("raw leaf.js"), stdout);
    assert(tail.includes("changed src"), stdout);
  }
  return (
    entries.join(", ") +
    " / later edit: " +
    (tail.includes("raw leaf.js") ? "yes" : "no")
  );
}
console.log("mode | Watchpack | base | head");
await Promise.all(
  ["fresh", "fresh-recent", "replace", "replace-recent"].map(async (mode) => {
    const row = await Promise.all([0, 1, 2].map((i) => check(mode, i)));
    console.log(mode, "|", row.join(" | "));
  }),
);
