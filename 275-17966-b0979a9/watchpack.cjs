const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");
const { setTimeout: wait } = require("node:timers/promises");
const Watchpack = require(process.argv[2]);
const wp = new Watchpack({ aggregateTimeout: 50 });
const root = fs.realpathSync(
  fs.mkdtempSync(path.join(require("node:os").tmpdir(), "symlink-")),
);
const dirs = ["target", "pkg"].flatMap((name) =>
  Array.from(
    { length: 12 },
    (_, i) => "group/" + name + "/" + name + "_" + String(i).padStart(2, "0"),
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
    const warm = "agg:group/target/target_00/index.js";
    for (let i = 0; i < 30 && !events.includes(warm); i++) {
      fs.writeFileSync(files[0], "warm up " + i);
      await wait(1000);
    }
    assert(events.includes(warm));
    events.length = 0;
    const staged = path.join(root, "staged");
    fs.symlinkSync(path.join(root, "group/target"), staged);
    require("node:child_process").execFileSync(process.env.SWAP_EXE, [
      path.join(root, "group/pkg"),
      staged,
    ]);
    for (
      let i = 0;
      i < 1200 && !events.includes("aggRemove:group/pkg/pkg_00/index.js");
      i++
    )
      await wait(50);
    assert(events.includes("aggRemove:group/pkg/pkg_00/index.js"));
    await wait(1000);
    assert(fs.existsSync(files[0]), "target file exists");
    const before = snapshot();
    console.log("replace", events.length, before);
    events.length = 0;
    fs.writeFileSync(path.join(root, "group/target/target_00/index.js"), "new");
    await wait(2000);
    fs.writeFileSync(files[0], "second edit");
    for (
      let i = 0;
      i < 30 && !events.includes("agg:group/top_11/index.js");
      i++
    ) {
      fs.writeFileSync(files.at(-1), "control " + i);
      await wait(1000);
    }
    await wait(3000);
    assert(events.includes("change:group/target/target_00/index.js"));
    assert(events.includes("agg:group/target/target_00/index.js"));
    assert(events.includes("agg:group/top_11/index.js"));
    assert(snapshot() > before);
    console.log("edit", events, before, snapshot());
  } finally {
    wp.close();
    fs.rmSync(root, { recursive: true, force: true });
  }
})();
