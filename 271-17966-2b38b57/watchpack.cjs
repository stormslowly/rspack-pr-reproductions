const fs = require("node:fs");
const path = require("node:path");
const { setTimeout: wait } = require("node:timers/promises");
const Watchpack = require(process.argv[2]);
const n = 20;
const root = fs.realpathSync(
  fs.mkdtempSync(path.join(require("os").tmpdir(), "fold-")),
);
const files = Array.from({ length: n }, (_, i) => {
  const dir = path.join(root, "d" + i);
  fs.mkdirSync(dir);
  const file = path.join(dir, "index.js");
  fs.writeFileSync(file, "v0");
  const past = new Date(Date.now() - 60000);
  fs.utimesSync(file, past, past);
  return file;
});
for (const name of ["first.js", "second.js"]) {
  const file = path.join(root, "d0", name);
  fs.writeFileSync(file, "old");
  const past = new Date(Date.now() - 60000);
  fs.utimesSync(file, past, past);
  files.push(file);
}
const wp = new Watchpack({ aggregateTimeout: 30 });
const events = [];
const record = (kind, file) =>
  events.push(kind + ":" + path.basename(file));
wp.on("remove", (file) => record("deleted", file));
wp.on("change", (file) => record("changed", file));
wp.on("aggregated", (changes, removed) => {
  for (const f of changes) record("aggChanged", f);
  for (const f of removed) record("aggDeleted", f);
});
const snapshot = () => {
  const map = new Map();
  wp.collectTimeInfoEntries(map, new Map());
  return map.get(files[0]);
};
(async () => {
  try {
    const startTime = Date.now();
    wp.watch({ files, startTime });
    await wait(500);
    const assert = require("node:assert/strict");
    assert(snapshot()?.timestamp);
    events.length = 0;
    fs.unlinkSync(files[0]);
    // Hold JS delivery until the subscription update.
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 600);
    wp.watch({ files: [files[0], ...files.slice(n)], startTime });
    await wait(150);
    fs.writeFileSync(files[n], "new");
    await wait(1100);
    assert.equal(snapshot(), null);
    assert(
      events.includes("deleted:index.js") &&
        events.includes("aggDeleted:index.js") &&
        events.includes("aggChanged:first.js"),
    );
    console.log(events, snapshot());
  } finally {
    wp.close();
    fs.rmSync(root, { recursive: true, force: true });
  }
})();
