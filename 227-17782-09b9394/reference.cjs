const fs = require("node:fs"),
  { join, resolve, basename } = require("node:path"),
  sleep = require("node:timers/promises").setTimeout;
const WP = require(resolve(process.argv[2])),
  mode = process.argv[3];
const root = fs.mkdtempSync("/tmp/wp17782-"),
  src = join(root, "src"),
  target = join(src, "config"),
  file = join(target, "leaf.js"),
  stage = join(root, "stage");
function old(p) {
  const t = (Date.now() - 60000) / 1000;
  fs.utimesSync(p, t, t);
}
fs.mkdirSync(src);
if (mode.includes("replace")) {
  fs.mkdirSync(target);
  old(target);
}
fs.mkdirSync(stage);
fs.writeFileSync(join(stage, "leaf.js"), "initial");
old(join(stage, "leaf.js"));
old(stage);
old(src);
const wp = new WP({ aggregateTimeout: 140 });
wp.on("change", (p, t) =>
  console.log(t === null ? "context" : "raw", basename(p)),
)
  .on("remove", (p) => console.log("remove", basename(p)))
  .on("aggregated", (c, d) => {
    for (const p of c) console.log("changed", basename(p));
    for (const p of d) console.log("deleted", basename(p));
  });
async function run() {
  wp.watch({ directories: [src], startTime: Date.now() });
  await sleep(420);
  console.log("trigger");
  if (mode.includes("recent"))
    fs.writeFileSync(join(stage, "leaf.js"), "recent");
  if (mode.includes("replace")) fs.rmdirSync(target);
  fs.renameSync(stage, target);
  await sleep(650);
  const f = new Map(),
    d = new Map();
  wp.collectTimeInfoEntries(f, d);
  console.log("snapshot", JSON.stringify(f.get(file)));
  console.log("edit");
  fs.writeFileSync(file, "updated");
  await sleep(480);
}
run().finally(() => {
  wp.close();
  fs.rmSync(root, { recursive: true });
});
