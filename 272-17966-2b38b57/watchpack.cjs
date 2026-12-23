const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");
const { setTimeout: wait } = require("node:timers/promises");
const Watchpack = require(process.argv[2]);
const wp = new Watchpack({ aggregateTimeout: 50 });
const root = fs.realpathSync(
  fs.mkdtempSync(path.join(require("node:os").tmpdir(), "case-")),
);
const dirs = ["mid_a", "mid_b"].flatMap((name) =>
  Array.from(
    { length: 12 },
    (_, i) => "group/" + name + "/sub_" + String(i).padStart(2, "0"),
  ),
);
for (let i = 0; i < 12; ++i)
  dirs.push("group/top_" + String(i).padStart(2, "0"));
const files = dirs.map((d) => {
  const dir = path.join(root, d);
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, "index.js");
  fs.writeFileSync(file, "old");
  const past = new Date(Date.now() - 60000);
  fs.utimesSync(file, past, past);
  return file;
});
const events = [];
wp.on("change", (p) => events.push("change:" + path.relative(root, p)));
wp.on("remove", (p) => events.push("remove:" + path.relative(root, p)));
wp.on("aggregated", (changes, removed) => {
  for (const p of changes) events.push("agg:" + path.relative(root, p));
  for (const p of removed) events.push("aggRemove:" + path.relative(root, p));
});
const snapshot = () => {
  const map = new Map();
  wp.collectTimeInfoEntries(map, new Map());
  return map.get(files[0])?.timestamp;
};
(async () => {
  try {
    wp.watch({ files, startTime: Date.now() });
    await wait(800);
    assert(snapshot());
    events.length = 0;
    fs.renameSync(
      path.join(root, "group/mid_a"),
      path.join(root, "group/MID_A"),
    );
    await wait(1000);
    assert(fs.existsSync(files[0]), "requires case-insensitive volume");
    const before = snapshot();
    console.log("rename", events.length, before);
    events.length = 0;
    fs.writeFileSync(path.join(root, "group/MID_A/sub_00/index.js"), "new");
    await wait(500);
    fs.writeFileSync(files.at(-1), "control");
    await wait(1500);
    assert(events.includes("change:group/mid_a/sub_00/index.js"));
    assert(events.includes("agg:group/mid_a/sub_00/index.js"));
    assert(events.includes("agg:group/top_11/index.js"));
    assert(snapshot() > before);
    console.log("edit", events, before, snapshot());
  } finally {
    wp.close();
    fs.rmSync(root, { recursive: true, force: true });
  }
})();
