const assert = require("node:assert/strict"),
  fs = require("node:fs"),
  os = require("node:os"),
  path = require("node:path");
const { setTimeout: wait } = require("node:timers/promises");
const { rspack } = require(path.join(process.env.RSPACK_CORE, "dist/index.js"));
const mode = process.argv[2],
  expect = Number(process.argv[3]);
async function test() {
  const temp = fs.realpathSync(
    fs.mkdtempSync(path.join(os.tmpdir(), "rs-scan-recovery-")),
  );
  const project = path.join(temp, "project"),
    prepared = path.join(temp, "prepared"),
    root = path.join(project, "generated");
  fs.mkdirSync(project);
  fs.mkdirSync(prepared);
  const entry = path.join(project, "switch.js"),
    file = path.join(root, "new.js"),
    loader = path.join(temp, "loader.cjs"),
    bridge = path.join(temp, "bridge.cjs"),
    out = path.join(temp, "dist");
  for (let i = 0; i < 420; i++)
    fs.writeFileSync(path.join(prepared, "scan-marker-" + i), "marker");
  fs.writeFileSync(entry, "module.exports='initial'");
  fs.writeFileSync(bridge, "module.exports={}");
  fs.writeFileSync(
    loader,
    `const fs=require("node:fs");const file=${JSON.stringify(file)}; module.exports=function(source) {
   this.addContextDependency(${JSON.stringify(root)});
   if(!source.includes("update")) return source;
   const done=this.async();const finish=()=>{this.addDependency(file); done(null,"module.exports="+JSON.stringify(fs.readFileSync(file,"utf8")));};
   if(fs.existsSync(file))finish(); else require(${JSON.stringify(bridge)}).duringBuild(finish);
 }`,
  );
  const sync = require(bridge);
  const flags = new Int32Array(new SharedArrayBuffer(4));
  let pending,
    seen = 0,
    rewatched = 0,
    doneCount = 0,
    problem;
  const removed = [],
    changed = [],
    rounds = [];
  sync.duringBuild = (cb) => {
    pending = cb;
    fs.renameSync(prepared, root);
  };
  const ignored = (p) => {
    if (
      (pending || seen) &&
      path.dirname(p) === root &&
      path.basename(p).startsWith("scan-marker-")
    ) {
      seen++;
      if (pending) {
        const finish = pending;
        pending = null;
        fs.writeFileSync(file, "generated");
        setImmediate(finish);
      }
      if (!rewatched || Date.now() - rewatched < 200)
        Atomics.wait(flags, 0, 0, 2);
    }
    return false;
  };
  const compiler = rspack({
    context: project,
    entry: "./switch.js",
    mode: "development",
    cache: false,
    devtool: false,
    output: { path: out, filename: "out.js", library: { type: "commonjs2" } },
    experiments: { nativeWatcher: mode === "native" },
    module: { rules: [{ test: /switch\.js$/, use: [loader] }] },
  });
  const adapter = compiler.watchFileSystem;
  const onChange = (p) => {
    if (p === file) changed.push({ p, exists: fs.existsSync(file) });
  };
  const onRemove = (p) => {
    if (p === file) removed.push({ p, exists: fs.existsSync(file) });
  };
  const watch = adapter.watch.bind(adapter);
  adapter.watch = function (files, dirs, ...rest) {
    const result = watch(files, dirs, ...rest);
    const watchingNew = new Set(files).has(file);
    rounds.push(watchingNew);
    if (watchingNew && !rewatched) rewatched = Date.now();
    adapter.watcher.on("remove", onRemove);
    adapter.watcher.on("change", onChange);
    return result;
  };
  const watching = compiler.watch(
    { aggregateTimeout: 45, ignored },
    (err, stats) => {
      if (err || stats.hasErrors())
        problem = err || Error(stats.toString({ errors: true }));
      doneCount++;
    },
  );
  async function until(fn, label) {
    const end = Date.now() + 12000;
    while (!fn()) {
      if (problem) throw problem;
      if (Date.now() > end)
        throw Error(
          label +
            " " +
            JSON.stringify({
              seen,
              rewatched,
              rounds,
              removed,
              changed,
              doneCount,
            }),
        );
      await wait(10);
    }
  }
  function output() {
    const p = path.join(out, "out.js");
    delete require.cache[require.resolve(p)];
    return require(p);
  }
  try {
    await until(() => rounds.length, "initial registration");
    await wait(300);
    fs.writeFileSync(entry, "module.exports='update'");
    await until(() => rewatched && seen >= 420, "scan and registration");
    await wait(600);
    const falseRemoves = removed.filter((e) => e.exists).length;
    assert.equal(output(), "generated");
    fs.writeFileSync(file, "real edit");
    await until(() => output() === "real edit", "real edit");
    console.log(
      JSON.stringify({ mode, falseRemoves, realEdit: true, seen, rounds }),
    );
    assert.equal(falseRemoves, expect);
  } finally {
    await new Promise((r) => watching.close(r));
    await new Promise((r) => compiler.close(r));
    fs.rmSync(temp, { recursive: true, force: true });
  }
}
test().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
