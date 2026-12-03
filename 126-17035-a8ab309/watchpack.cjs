const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { once } = require("node:events");
const { setTimeout: wait } = require("node:timers/promises");
const pkg = process.env.WATCHPACK_ROOT || "watchpack";
assert.equal(require(pkg + "/package.json").version, "2.6.4");
const Watchpack = require(pkg);
async function trial(alternate) {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), "rspack-case-"));
  const root = fs.realpathSync(temp),
    actual = path.join(root, "theme.css");
  const file = path.join(root, alternate ? "Theme.css" : "theme.css"),
    marker = path.join(root, "control.txt");
  fs.writeFileSync(actual, "old theme");
  fs.writeFileSync(marker, "old control");
  assert.equal(fs.statSync(file).ino, fs.statSync(actual).ino);
  const aged = (Date.now() - 60000) / 1000;
  for (const p of [actual, marker, root]) fs.utimesSync(p, aged, aged);
  const wp = new Watchpack({ aggregateTimeout: 30 });
  const batches = [];
  wp.on("aggregated", (changes, removals) =>
    batches.push(new Set([...changes, ...removals])),
  );
  try {
    await wait(500);
    wp.watch({
      files: [file, marker],
      directories: [root],
      missing: [],
      startTime: Date.now(),
    });
    await wait(850);
    const stale = batches.filter((b) => b.has(file)).length;
    assert.ok(fs.statSync(file).isFile());
    const next = once(wp, "aggregated", { signal: AbortSignal.timeout(6000) });
    fs.writeFileSync(marker, "new control");
    assert.ok((await next)[0].has(marker));
    return stale;
  } finally {
    wp.close();
    fs.rmSync(temp, { recursive: true, force: true });
  }
}
(async () => {
  const exact = await trial(false),
    alternate = await trial(true);
  console.log(JSON.stringify({ exact, alternate, realEdit: true }));
  assert.deepEqual([exact, alternate], [0, 0]);
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
