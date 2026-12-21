const fs = require("node:fs");
const assert = require("node:assert/strict");
const { basename, join, resolve } = require("node:path");
const sleep = require("node:timers/promises").setTimeout;
const Watchpack = require(resolve(process.argv[2]));
const mode = process.argv[3];
const root = fs.mkdtempSync("/tmp/watchpack-17782-");
const dir = join(root, "src"),
  gate = join(dir, "gate"),
  file = join(dir, "child.js"),
  deep = join(dir, "nested/deep.js"),
  marker = join(mode === "deep" ? root : dir, "ready.js"),
  staged = join(root, "staged");
const age = (Date.now() - 60000) / 1000;
fs.mkdirSync(dir);
if (mode === "deep") {
  fs.mkdirSync(join(dir, "nested"));
  fs.writeFileSync(deep, "0");
}
for (const p of [gate, staged, marker]) fs.writeFileSync(p, "0");
for (const p of [
  gate,
  staged,
  marker,
  dir,
  ...(mode === "deep" ? [deep, join(dir, "nested")] : []),
])
  fs.utimesSync(p, age, age);
let moved = false;
const move = () => {
  console.log("trigger");
  fs.renameSync(staged, file);
  moved = true;
};
const wp = new Watchpack({
  aggregateTimeout: 30,
  ignored(p) {
    if (mode === "race" && p === gate && !moved) move();
    return p === gate && mode !== "deep";
  },
});
wp.on("change", (p) => console.log("raw", basename(p))).on("remove", (p) =>
  console.log("remove", basename(p)),
);
wp.on("aggregated", (changes, removals) => {
  for (const p of changes) console.log("changed", basename(p));
  for (const p of removals) console.log("deleted", basename(p));
});
async function check() {
  if (mode === "deep") await sleep(2200);
  const missing =
    mode === "deep" ? [dir] : ["ignored", "quiet"].includes(mode) ? [] : [file];
  wp.watch({ files: [marker], missing, startTime: Date.now() });
  await sleep(250);
  if (mode === "deep") console.log("trigger");
  if (mode === "late") move();
  if (mode === "race") assert(moved);
  if (mode === "deep") fs.writeFileSync(deep, "1");
  if (["ignored", "quiet"].includes(mode)) {
    const startTime = Date.now();
    await sleep(50);
    if (mode === "ignored") fs.writeFileSync(gate, "changed");
    await sleep(300);
    console.log("attach");
    wp.watch({ files: [marker], directories: [dir], startTime });
  }
  await sleep(500);
  const f = new Map();
  wp.collectTimeInfoEntries(f, new Map());
  for (const p of [file, deep])
    if (f.has(p))
      console.log("snapshot", basename(p), JSON.stringify(f.get(p)));
  console.log("marker");
  fs.writeFileSync(marker, "1");
  await sleep(350);
}
check().finally(() => {
  wp.close();
  fs.rmSync(root, { recursive: true });
});
