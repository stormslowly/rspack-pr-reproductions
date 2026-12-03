const fs = require("node:fs"),
  os = require("node:os"),
  path = require("node:path"),
  assert = require("node:assert/strict");
const { createRequire } = require("node:module"),
  { setTimeout: wait } = require("node:timers/promises");
const pkg = process.env.WATCHPACK_ROOT || "watchpack";
assert.equal(require(pkg + "/package.json").version, "2.6.4");
const WP = require(pkg),
  io = createRequire(require.resolve(pkg + "/package.json"))("graceful-fs");
async function until(fn, label) {
  const end = Date.now() + 6500;
  while (!fn()) {
    if (Date.now() > end) throw Error(label);
    await wait(8);
  }
}
(async () => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), "watch-recovery-"));
  const project = path.join(temp, "project"),
    prepared = path.join(temp, "prepared");
  fs.mkdirSync(project);
  fs.mkdirSync(prepared);
  const root = path.join(project, "generated"),
    file = path.join(root, "new.js"),
    marker = path.join(root, "scan-marker"),
    control = path.join(project, "switch.js");
  fs.writeFileSync(control, "old");
  fs.utimesSync(control, 1600000000, 1600000000);
  fs.writeFileSync(path.join(prepared, "scan-marker"), "marker");
  const opts = { aggregateTimeout: 20 };
  const first = new WP(opts),
    second = new WP(opts);
  let held,
    used = false;
  const original = io.lstat;
  io.lstat = function (p, ...args) {
    if (p !== marker || used) return original.call(this, p, ...args);
    used = true;
    const cb = args.pop();
    return original.call(this, p, ...args, (...r) => {
      held = () => cb(...r);
    });
  };
  const changes = [],
    removes = [],
    aggregates = [];
  try {
    first.on("aggregated", (c) => aggregates.push(c));
    first.watch({
      files: [control],
      directories: [root],
      startTime: Date.now(),
    });
    await wait(200);
    fs.writeFileSync(control, "start rebuild");
    await until(() => aggregates.some((c) => c.has(control)), "rebuild input");
    first.pause();
    const start = Date.now();
    fs.renameSync(prepared, root);
    await until(() => held, "recovery scan");
    fs.writeFileSync(file, "generated");
    second.on("change", (p) => changes.push(p));
    second.on("remove", (p) => removes.push(p));
    second.watch({
      files: [control, file],
      directories: [root],
      startTime: start,
    });
    first.close();
    held();
    await wait(450);
    assert.ok(fs.statSync(file).isFile());
    const count = removes.filter((p) => p === file).length;
    const before = changes.length;
    fs.writeFileSync(file, "real edit");
    await until(() => changes.slice(before).includes(file), "real edit");
    const beforeDelete = removes.length;
    fs.unlinkSync(file);
    await until(
      () => removes.slice(beforeDelete).includes(file),
      "actual deletion",
    );
    console.log(
      JSON.stringify({ falseRemoves: count, realEdit: true, realDelete: true }),
    );
    assert.equal(count, 0);
  } finally {
    io.lstat = original;
    second.close();
    first.close();
    fs.rmSync(temp, { recursive: true, force: true });
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
