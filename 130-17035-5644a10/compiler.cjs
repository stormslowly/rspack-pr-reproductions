const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const assert = require("node:assert/strict");
const { setTimeout: delay } = require("node:timers/promises");
const { rspack } = require(path.join(process.env.RSPACK_CORE, "dist/index.js"));
async function run(mode, scenario, want) {
  const tmp = fs.realpathSync(
    fs.mkdtempSync(path.join(os.tmpdir(), "watch-read-register-")),
  );
  const inputs = path.join(tmp, "inputs");
  fs.mkdirSync(inputs);
  const entry = path.join(tmp, "entry.js"),
    setting = path.join(inputs, "setting.txt"),
    keep = path.join(inputs, "keep.txt");
  const bridge = path.join(tmp, "bridge.cjs"),
    loader = path.join(tmp, "loader.cjs"),
    out = path.join(tmp, "out");
  const demote = scenario.startsWith("demote");
  const optional = scenario.endsWith("-missing");
  fs.writeFileSync(
    entry,
    demote ? "module.exports='context-on'" : "module.exports='idle'",
  );
  if (!optional) fs.writeFileSync(setting, "OLD");
  fs.writeFileSync(keep, "stable");
  fs.writeFileSync(bridge, "module.exports={}");
  fs.writeFileSync(
    loader,
    `const fs=require("node:fs");
const bridge=require(${JSON.stringify(bridge)}), setting=${JSON.stringify(setting)};
module.exports=function(source){
  this.addDependency(${JSON.stringify(keep)});
  if (source.includes("context-on")) this.addContextDependency(${JSON.stringify(inputs)});
  if (!source.includes("read-setting")) return source;
  const exists = fs.existsSync(setting);
  if (exists) this.addDependency(setting); else this.addMissingDependency(setting);
  const text = exists ? fs.readFileSync(setting,"utf8") : "MISSING";
  const cb=this.async();
  bridge.afterRead().then(()=>cb(null,"module.exports="+JSON.stringify(text)),cb);
};`,
  );
  const aged = (Date.now() - 60000) / 1000;
  for (const p of [
    entry,
    ...(optional ? [] : [setting]),
    keep,
    bridge,
    loader,
    inputs,
    tmp,
  ])
    fs.utimesSync(p, aged, aged);
  // The external driver edits the input only after the loader has read it, before watch() receives the dependencies.
  let release,
    reads = 0;
  const mayFinish = new Promise((r) => {
    release = r;
  });
  require(bridge).afterRead = () => {
    reads++;
    return mayFinish;
  };
  const runs = [],
    watches = [];
  const compiler = rspack({
    context: tmp,
    entry: "./entry.js",
    mode: "development",
    cache: false,
    devtool: false,
    experiments: { nativeWatcher: mode === "native" },
    output: { path: out, filename: "app.js", library: { type: "commonjs2" } },
    module: { rules: [{ test: /entry\.js$/, use: [loader] }] },
  });
  const adapter = compiler.watchFileSystem,
    watch = adapter.watch.bind(adapter);
  adapter.watch = function (files, dirs, missing, start, ...rest) {
    assert.ok(
      new Set(files).has(keep),
      "keep.txt must remain subscribed in every round",
    );
    const saved = {
      setting: new Set(files).has(setting) || new Set(missing).has(setting),
      context: new Set(dirs).has(inputs),
      kind: new Set(missing).has(setting) ? "missing" : "file",
      start,
      mtime: fs.statSync(setting, { throwIfNoEntry: false })?.mtimeMs,
    };
    const result = watch(files, dirs, missing, start, ...rest);
    watches.push(saved);
    return result;
  };
  const bundle = path.join(out, "app.js");
  function value() {
    delete require.cache[require.resolve(bundle)];
    return require(bundle);
  }
  let error;
  const watching = compiler.watch({ aggregateTimeout: 50 }, (err, stats) => {
    if (err || stats.hasErrors())
      error = err || Error(stats.toString({ errors: true }));
    else runs.push(value());
  });
  async function until(f, msg) {
    const end = Date.now() + 8000;
    while (!f()) {
      if (error) throw error;
      if (Date.now() > end)
        throw Error(msg + " " + JSON.stringify({ runs, watches }));
      await delay(10);
    }
  }
  try {
    await until(() => watches.length > 0, "initial watch");
    assert.equal(watches[0].context, demote);
    const beforeSwitch = watches.length;
    await delay(250);
    fs.writeFileSync(entry, "module.exports='context-off'");
    await until(
      () => watches.slice(beforeSwitch).some((w) => !w.context),
      "second registration retains keep.txt only",
    );
    await delay(250);
    fs.writeFileSync(entry, "module.exports='read-setting'");
    await until(() => reads > 0, "loader read");
    await delay(100);
    fs.writeFileSync(setting, "NEW");
    await delay(350);
    release();
    await until(() => watches.some((r) => r.setting), "subscription");
    await delay(1200);
    const beforeControl = value();
    const registration = watches.find((w) => w.setting);
    assert.equal(registration.context, false);
    assert.equal(registration.kind, optional ? "missing" : "file");
    assert.ok(registration.mtime > registration.start);
    const pre = runs.slice();
    fs.writeFileSync(setting, "CONTROL");
    await until(() => runs.includes("CONTROL"), "live edit");
    console.log(
      JSON.stringify({
        mode,
        scenario,
        pre,
        beforeControl,
        control: value(),
        ...registration,
      }),
    );
    assert.equal(beforeControl, want);
  } finally {
    release();
    await new Promise((r) => watching.close(r));
    await new Promise((r) => compiler.close(r));
    fs.rmSync(tmp, { force: true, recursive: true });
  }
}
run(...process.argv.slice(2)).catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
