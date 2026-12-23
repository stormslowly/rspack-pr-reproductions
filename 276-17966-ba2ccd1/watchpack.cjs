const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");
const { setTimeout: wait } = require("node:timers/promises");
const Watchpack = require(process.argv[2]);
const wp = new Watchpack({ aggregateTimeout: 50 });
const root = fs.realpathSync(
  fs.mkdtempSync(path.join(require("node:os").tmpdir(), "child-")),
);
const files = Array.from(
  { length: 20 },
  (_, i) => "pkg/d" + String(i).padStart(2, "0"),
)
  .concat("control")
  .map((name) => {
    const dir = path.join(root, name);
    fs.mkdirSync(dir, { recursive: true });
    const file = path.join(dir, "index.js");
    fs.writeFileSync(file, "old");
    const past = new Date(Date.now() - 60000);
    fs.utimesSync(file, past, past);
    return file;
  });
const events = [];
wp.on("error", (err) => events.push("error:" + err));
wp.on("remove", (p) => events.push("remove:/" + path.relative(root, p)));
wp.on("aggregated", (changes, removed) => {
  for (const p of removed) events.push("aggRemove:/" + path.relative(root, p));
  for (const p of changes) events.push("agg:/" + path.relative(root, p));
});
async function control(phase) {
  for (let i = 0; i < 30 && !events.includes("agg:/control/index.js"); i++) {
    fs.writeFileSync(files.at(-1), phase + i);
    await wait(1000);
  }
  assert(events.includes("agg:/control/index.js"));
}
(async () => {
  try {
    wp.watch({ files, startTime: Date.now() });
    await wait(800);
    await control("warm");
    assert(!events.some((e) => e.startsWith("error:")));
    events.length = 0;
    const empty = path.join(root, "empty");
    const staged = path.join(root, "staged");
    fs.mkdirSync(empty);
    fs.symlinkSync(empty, staged);
    require("node:child_process").execFileSync(process.env.SWAP_EXE, [
      path.join(root, "pkg"),
      staged,
    ]);
    for (
      let i = 0;
      i < 1200 && events.filter((e) => e.startsWith("aggRemove:")).length < 20;
      i++
    )
      await wait(50);
    await control("after");
    const map = new Map();
    wp.collectTimeInfoEntries(map, new Map());
    const missing = files
      .slice(0, -1)
      .filter((f) => map.get(f) === null).length;
    console.log(missing, JSON.stringify(events));
  } finally {
    wp.close();
    fs.rmSync(root, { force: true, recursive: true });
  }
})();
