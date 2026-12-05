const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { setTimeout: delay } = require("node:timers/promises");
const { rspack } = require(path.join(process.env.RSPACK_CORE, "dist/index.js"));
async function main() {
  const [engine, scenario, expected] = process.argv.slice(2);
  const count = Number(scenario);
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "context-attach-")));
  const inputs = path.join(root, "templates");
  fs.mkdirSync(inputs);
  const keep = path.join(inputs, "keep.txt");
  const template = path.join(inputs, "a.html");
  const entry = path.join(root, "entry.js");
  const bridge = path.join(root, "bridge.cjs");
  const loader = path.join(root, "loader.cjs");
  const output = path.join(root, "out");
  fs.writeFileSync(entry, "module.exports='idle'");
  fs.writeFileSync(keep, "stable");
  fs.writeFileSync(template, "template");
  const disposable = Array.from({length:count}, (_,i) => path.join(inputs, "part-"+i));
  for (const file of disposable) fs.writeFileSync(file, "old");
  fs.writeFileSync(bridge, "module.exports={}");
  let release, reads = 0;
  const barrier = new Promise(resolve => { release = resolve; });
  require(bridge).afterRead = () => { reads++; return barrier; };
  fs.writeFileSync(loader, `
const fs = require("node:fs");
module.exports = function (source) {
  this.addDependency(${JSON.stringify(keep)});
  if (!source.includes("list")) return source;
  const target = ${JSON.stringify(template)};
  const exists = fs.existsSync(target);
  if (exists) this.addDependency(target); else this.addMissingDependency(target);
  const text = exists ? fs.readFileSync(target, "utf8") : "MISSING";
  const callback = this.async();
  require(${JSON.stringify(bridge)}).afterRead().then(() => callback(null, "module.exports=" + JSON.stringify(text)), callback);
};`);
  const past = (Date.now() - 60000) / 1000;
  for (const name of [keep, template, entry, bridge, loader, inputs, root]) fs.utimesSync(name, past, past);
  const compiler = rspack({
    mode:"development", cache:false, devtool:false, context:root, entry:"./entry.js",
    experiments:{nativeWatcher:engine==="native"},
    module:{rules:[{test:/entry\.js$/,use:[loader]}]},
    output:{path:output,filename:"main.js",library:{type:"commonjs2"}},
  });
  const runs = [], registrations = [];
  const adapter = compiler.watchFileSystem, original = adapter.watch.bind(adapter);
  adapter.watch = function(files, dirs, missing, start, ...rest) {
    assert.ok(new Set(files).has(keep));
    assert.ok(!new Set(dirs).has(inputs));
    const record = { target:new Set(files).has(template), start, mtime:fs.statSync(inputs).mtimeMs };
    const ret = original(files, dirs, missing, start, ...rest);
    registrations.push(record);
    return ret;
  };
  let error;
  const watching = compiler.watch({aggregateTimeout:25,followSymlinks:false}, (err, stats) => {
    if (err || stats.hasErrors()) { error = err || Error(stats.toString()); return; }
    const bundle = path.join(output, "main.js");
    delete require.cache[require.resolve(bundle)];
    runs.push(require(bundle));
  });
  async function until(check) {
    const limit = Date.now() + 8000;
    while (!check()) {
      if (error) throw error;
      assert.ok(Date.now() < limit, JSON.stringify({runs, registrations}));
      await delay(10);
    }
  }
  try {
    await until(() => registrations.length > 0);
    assert.equal(registrations[0].target, false);
    await delay(350);
    fs.writeFileSync(entry, "module.exports='list'");
    await until(() => reads > 0);
    await delay(150);
    fs.unlinkSync(template);
    await delay(160);
    for (const file of disposable) fs.unlinkSync(file);
    await delay(850);
    release();
    await until(() => registrations.some(r => r.target));
    const {start, mtime} = registrations.find(r => r.target);
    assert.ok(mtime > start);
    await delay(1500);
    const before = runs.slice();
    fs.appendFileSync(entry, "\n// control");
    const disk = "MISSING";
    await until(() => runs.length > before.length && runs.at(-1) === disk);
    console.log(JSON.stringify({engine, scenario, before, control:runs.at(-1)}));
    assert.equal(before.at(-1), expected);
  } finally {
    release();
    await new Promise(resolve => watching.close(resolve));
    await new Promise(resolve => compiler.close(resolve));
    fs.rmSync(root, {recursive:true});
  }
}
main().catch(err => { console.error(err); process.exitCode=1; });
