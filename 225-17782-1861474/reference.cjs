const fs = require("node:fs");
const { basename, join, resolve } = require("node:path");
const sleep = require("node:timers/promises").setTimeout;
const Watchpack = require(resolve(process.argv[2]));
const mode = process.argv[3];
const root = fs.mkdtempSync("/tmp/wp17782-");
const src = join(root, "src");
fs.mkdirSync(src);
const target = join(src, "config"),
  stage = join(root, "staged"),
  marker = join(root, "ready.js");
fs.writeFileSync(marker, "0");
const direct = mode.startsWith("direct");
fs.mkdirSync(stage);
if (direct) fs.writeFileSync(target, "old");
const age = (Date.now() - 60000) / 1000;
for (const p of [stage, marker, src, ...(direct ? [target] : [])])
  fs.utimesSync(p, age, age);
const wp = new Watchpack({ aggregateTimeout: 180 });
wp.on("change", (p, t) =>
  console.log(t === null ? "context" : "raw", basename(p)),
).on("remove", (p) => console.log("remove", basename(p)));
wp.on("aggregated", (changes, removals) => {
  for (const p of changes) console.log("changed", basename(p));
  for (const p of removals) console.log("deleted", basename(p));
});
function snapshot() {
  const f = new Map();
  wp.collectTimeInfoEntries(f, new Map());
  console.log("snapshot", JSON.stringify(f.get(target)));
}
async function run() {
  wp.watch({
    files: direct ? [marker, target] : [marker],
    directories: [src],
    missing: direct ? [] : [target],
    startTime: Date.now(),
  });
  await sleep(400);
  if (!direct) fs.writeFileSync(target, "old");
  await sleep(500);
  snapshot();
  console.log("trigger");
  fs.unlinkSync(target);
  if (mode.endsWith("slow")) await sleep(100);
  fs.renameSync(stage, target);
  await sleep(750);
  snapshot();
  console.log("marker");
  fs.writeFileSync(marker, "1");
  await sleep(400);
}
run().finally(() => {
  wp.close();
  fs.rmSync(root, { recursive: true });
});
