const assert = require("node:assert/strict");
const { once } = require("node:events");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { setTimeout: sleep } = require("node:timers/promises");
const Watchpack = require(process.argv[2]);

async function check(fast) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "wp-17965-"));
  const marker = path.join(dir, "marker.js");
  const file = path.join(dir, "theme.js");
  const events = [];
  const watcher = new Watchpack({ aggregateTimeout: 25, poll: 600 });
  watcher.on("remove", p => events.push("remove " + path.basename(p)));
  watcher.on("change", p => events.push("change " + path.basename(p)));
  watcher.on("aggregated", (changes, removals) => {
    for (const p of removals) events.push("deleted " + path.basename(p));
    for (const p of changes) events.push("changed " + path.basename(p));
  });
  try {
    fs.writeFileSync(marker, "marker");
    const old = new Date(Date.now() - 60000);
    fs.utimesSync(marker, old, old);
    watcher.watch({ files: [marker], startTime: Date.now() });
    await once(watcher, "ready");
    const ready = Date.now();
    await sleep(50);
    watcher.pause();
    const startTime = Date.now();
    fs.writeFileSync(file, "v1");
    await sleep(80);
    assert.equal(fs.readFileSync(file, "utf8"), "v1");
    fs.unlinkSync(file);
    await sleep(fast ? 80 : 700);
    watcher.watch({ files: [marker, file], startTime });
    if (fast) assert(Date.now() - ready < 500);
    await sleep(1450);
    console.log(fast ? "fast" : "slow", events.splice(0));
    fs.writeFileSync(file, "v2");
    await sleep(800);
    fs.unlinkSync(file);
    await sleep(800);
    assert.deepEqual(events, ["change theme.js", "changed theme.js", "remove theme.js", "deleted theme.js"]);
  } finally {
    watcher.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
}
Promise.all([check(true), check(false)]).catch(err => { console.error(err); process.exitCode = 1; });
