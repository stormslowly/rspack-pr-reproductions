import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { resolve } from "node:path";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";
const run = promisify(execFile);
const [base, head, wp] = process.argv.slice(2);
assert.equal(process.platform, "linux");
const reference = fileURLToPath(new URL("./reference.cjs", import.meta.url));
const cases = {
  race: ["child.js", "child.js", null],
  late: ["child.js", "child.js", "child.js"],
  ignored: [null, null, "src"],
  quiet: [null, null, null],
  deep: [null, null, "src"],
};
async function check(mode, index, expected) {
  const command =
    index === 0
      ? [process.execPath, [reference, wp, mode]]
      : [resolve(index === 1 ? base : head, "pr17782check"), [mode]];
  const { stdout } = await run(...command, { timeout: 15000 });
  const lines = stdout.trim().split("\n");
  const start = lines.indexOf(
    ["ignored", "quiet"].includes(mode) ? "attach" : "trigger",
  );
  const end = lines.indexOf("marker");
  assert(start >= 0 && end > start, stdout);
  const updates = lines
    .slice(start + 1, end)
    .filter((x) => /^(raw|changed|deleted|remove|context) /.test(x));
  assert(!lines.some((x) => x.startsWith("error ")), stdout);
  if (expected) {
    const raw = mode === "deep" ? "deep.js" : expected;
    assert.equal(updates[0], "raw " + raw, stdout);
    assert(updates.includes("changed " + expected), stdout);
    assert(
      updates.every((x) => x === "raw " + raw || x === "changed " + expected),
      stdout,
    );
  } else assert.deepEqual(updates, [], stdout);
  if (mode === "race" || mode === "late") {
    const row = lines.find((x) => x.startsWith("snapshot child.js "));
    assert(row, stdout);
    const safe = Number(row.match(/(?:safe_time|safeTime)"?: *(\d+)/)[1]);
    const timestamp = Number(row.match(/timestamp"?: *(\d+)/)[1]);
    assert.equal(safe - timestamp > 30000, !!expected, stdout);
  }
  if (mode === "deep")
    assert.equal(
      lines.some((x) => x.startsWith("snapshot deep.js ")),
      index === 2,
      stdout,
    );
  assert(lines.slice(end + 1).includes("changed ready.js"), stdout);
  if (index !== 0) assert.equal(lines.at(-1), "pending ({}, {})", stdout);
  return updates.join(", ") || "silent";
}
console.log("mode | Watchpack | base | head");
for (const [mode, results] of Object.entries(cases)) {
  console.log(
    mode,
    "|",
    (
      await Promise.all(
        results.map((expected, index) => check(mode, index, expected)),
      )
    ).join(" | "),
  );
}
