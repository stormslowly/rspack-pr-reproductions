const fs = require("node:fs"),
  { join, resolve, basename } = require("node:path"),
  sleep = require("node:timers/promises").setTimeout;
const WP = require(resolve(process.argv[2])),
  mode = process.argv[3];
const root = fs.mkdtempSync("/tmp/wp17782-"),
  src = join(root, "src"),
  target = join(src, "config"),
  file = join(target, "leaf"),
  stage = join(root, "stage"),
  marker = join(root, "ready");
function old(p) {
  const t = (Date.now() - 60000) / 1000;
  fs.utimesSync(p, t, t);
}
fs.writeFileSync(marker, "0");
old(marker);
fs.mkdirSync(target, { recursive: true });
fs.mkdirSync(stage);
old(target);
old(stage);
old(src);
const files = [marker],
  directories = [src];
if (mode.startsWith("both")) directories.push(target);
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
  wp.watch({
    files,
    directories,
    missing: mode.startsWith("missing") ? [file] : [],
    startTime: Date.now(),
  });
  await sleep(450);
  console.log("trigger");
  fs.rmdirSync(target);
  if (mode.includes("slow")) await sleep(80);
  fs.renameSync(stage, target);
  await sleep(680);
  const f = new Map(),
    d = new Map();
  wp.collectTimeInfoEntries(f, d);
  for (const p of [target, file])
    console.log(
      "snap",
      basename(p),
      [f, d]
        .map((m) => (!m.has(p) ? "?" : m.get(p) === null ? "-" : "+"))
        .join(""),
    );
  console.log("edit");
  fs.writeFileSync(file, "edit");
  await sleep(550);
  console.log("marker");
  fs.writeFileSync(marker, "1");
  await sleep(330);
}
run().finally(() => {
  wp.close();
  fs.rmSync(root, { recursive: true });
});
