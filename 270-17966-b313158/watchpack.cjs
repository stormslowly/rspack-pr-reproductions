const fs = require("node:fs");
const path = require("node:path");
const { setTimeout: wait } = require("node:timers/promises");
const Watchpack = require(process.argv[2]);
const n = 19;
const root = fs.realpathSync(
  fs.mkdtempSync(path.join(require("os").tmpdir(), "fold-")),
);
const files = Array.from({ length: n + 1 }, (_, i) => {
  const dir = path.join(root, "d" + i);
  fs.mkdirSync(dir);
  const file = path.join(dir, "index.js");
  fs.writeFileSync(file, "v0");
  const past = new Date(Date.now() - 60000);
  fs.utimesSync(file, past, past);
  return file;
});
const wp = new Watchpack({ aggregateTimeout: 30 });
const events = [];
const record = (kind, file) =>
  events.push(kind + ":" + path.basename(path.dirname(file)));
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
    wp.watch({ files: files.slice(0, n), startTime });
    await wait(500);
    const assert = require("node:assert/strict");
    assert(snapshot()?.timestamp);
    events.length = 0;
    fs.unlinkSync(files[0]);
    // Hold JS delivery until the subscription update.
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 600);
    wp.watch({ files, startTime });
    await wait(150);
    fs.writeFileSync(files[1], "new");
    await wait(1100);
    assert.equal(snapshot(), null);
    assert(
      events.includes("deleted:d0") &&
        events.includes("aggDeleted:d0") &&
        events.includes("aggChanged:d1"),
    );
    console.log(events, snapshot());
  } finally {
    wp.close();
    fs.rmSync(root, { recursive: true, force: true });
  }
})();
