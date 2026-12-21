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
      : [resolve(index === 1 ? base : head, "order17782"), [mode]];
  const { stdout } = await run(cmd, args, { timeout: 12000 });
  const lines = stdout.trim().split("\n");
  const start = lines.indexOf("trigger"),
    end = lines.indexOf("marker");
  assert(start > 0 && end > start, stdout);
  assert(!lines.some((x) => x.startsWith("error ")), stdout);
  assert(lines.slice(end + 1).includes("changed ready.js"), stdout);
  if (index !== 0) assert.equal(lines.at(-1), "pending ({}, {})", stdout);
  const events = lines.slice(start + 1, end);
  assert.equal(
    events.pop(),
    index === 0 ? "snapshot {}" : "snapshot ExistenceOnlyTimeEntry",
    stdout,
  );
  const callbacks = events
    .filter((x) => /^(raw|context|remove) config$/.test(x))
    .map((x) => x.split(" ")[0]);
  const aggregate = events.filter((x) => /^(changed|deleted) /.test(x)).sort();
  const slow = mode.endsWith("slow");
  if (index === 0) {
    assert.deepEqual(callbacks, ["remove", "context", "raw", "raw"], stdout);
  } else if (index === 1) {
    assert.deepEqual(
      callbacks,
      slow ? ["remove", "context", "raw"] : ["raw"],
      stdout,
    );
  } else {
    assert.deepEqual(
      callbacks,
      slow ? ["remove", "context", "raw"] : ["remove", "raw", "context"],
      stdout,
    );
  }
  const expected = ["changed src"];
  if (index !== 1 || mode.startsWith("missing"))
    expected.push("changed config");
  else if (slow) expected.push("deleted config");
  assert.deepEqual(aggregate, expected.sort(), stdout);
  return callbacks.join(" -> ") + " / " + aggregate.join(", ");
}
console.log("mode | Watchpack | base | head");
await Promise.all(
  ["direct", "missing", "direct-slow", "missing-slow"].map(async (mode) => {
    const results = await Promise.all([0, 1, 2].map((i) => check(mode, i)));
    console.log(mode, "|", results.join(" | "));
  }),
);
