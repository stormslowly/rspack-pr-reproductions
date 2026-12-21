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
      : [resolve(index === 1 ? base : head, "tree17782"), [mode]];
  const { stdout } = await run(cmd, args, { timeout: 15000 });
  const lines = stdout.trim().split("\n");
  const start = lines.indexOf("trigger"),
    end = lines.indexOf("edit"),
    marker = lines.indexOf("marker");
  assert(start > 0 && end > start && marker > end, stdout);
  assert(!lines.some((x) => x.startsWith("error ")), stdout);
  assert(lines.slice(marker + 1).includes("changed ready"), stdout);
  if (index !== 0) assert.equal(lines.at(-1), "pending ({}, {})", stdout);
  const events = lines.slice(start + 1, end);
  const callbacks = events
    .filter((x) => /^(raw|context|remove) config$/.test(x))
    .map((x) => x.split(" ")[0]);
  const aggregate = events.filter((x) => /^(changed|deleted) /.test(x)).sort();
  const edits = lines.slice(end + 1, marker);
  assert(events.includes("snap config ++"), stdout);
  if (index === 2) {
    assert(callbacks.includes("raw"), stdout);
    assert.equal(callbacks.at(-1), "context", stdout);
    assert(!aggregate.includes("deleted config"), stdout);
    assert(aggregate.includes("changed src"), stdout);
    if (mode.startsWith("both"))
      assert(aggregate.includes("changed config"), stdout);
    assert(edits.includes("changed src"), stdout);
  } else {
    assert(callbacks.length === 0 || callbacks.at(-1) === "raw", stdout);
  }
  return (
    (callbacks.join(" -> ") || "silent") +
    " / " +
    (aggregate.join(", ") || "silent") +
    " / " +
    edits.filter((x) => x.startsWith("changed")).join(",")
  );
}
console.log("mode | Watchpack | base | head");
await Promise.all(
  ["both", "missing"].map(async (mode) => {
    const results = await Promise.all([0, 1, 2].map((i) => check(mode, i)));
    console.log(mode, "|", results.join(" | "));
  }),
);
