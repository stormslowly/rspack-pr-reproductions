const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { setTimeout: wait } = require("node:timers/promises");
const { rspack } = require(path.join(process.env.RSPACK_CORE, "dist/index.js"));

async function trial(mode, alternate) {
  const temp = fs.realpathSync(
    fs.mkdtempSync(path.join(os.tmpdir(), "case-spelling-")),
  );
  const root = path.join(temp, "assets");
  fs.mkdirSync(root);
  const file = path.join(root, alternate ? "Theme.css" : "theme.css");
  const actual = path.join(root, "theme.css");
  const marker = path.join(root, "control.txt");
  const entry = path.join(temp, "entry.js");
  const loader = path.join(temp, "loader.cjs");
  const output = path.join(temp, "dist");
  fs.writeFileSync(entry, "module.exports = null;");
  fs.writeFileSync(actual, "theme");
  fs.writeFileSync(marker, "before");
  assert.equal(fs.statSync(actual).ino, fs.statSync(file).ino);
  fs.writeFileSync(
    loader,
    `const fs = require("node:fs");
module.exports = function () {
  this.addDependency(${JSON.stringify(file)});
  this.addDependency(${JSON.stringify(marker)});
  this.addContextDependency(${JSON.stringify(root)});
  return "module.exports = " + JSON.stringify(fs.readFileSync(${JSON.stringify(file)},"utf8") + ":" + fs.readFileSync(${JSON.stringify(marker)},"utf8"));
};`,
  );
  const age = (Date.now() - 60000) / 1000;
  for (const p of [file, marker, entry, loader, root, temp])
    fs.utimesSync(p, age, age);
  await wait(500);
  const compiler = rspack({
    context: temp,
    entry: "./entry.js",
    mode: "development",
    cache: false,
    devtool: false,
    experiments: { nativeWatcher: mode === "native" },
    output: {
      path: output,
      filename: "out.js",
      library: { type: "commonjs2" },
    },
    module: { rules: [{ test: /entry\.js$/, use: [loader] }] },
  });
  const adapter = compiler.watchFileSystem;
  const watch = adapter.watch.bind(adapter);
  const rounds = [];
  adapter.watch = function (files, dirs, ...rest) {
    assert.ok(new Set(files).has(file));
    assert.ok(new Set(dirs).has(root));
    const result = watch(files, dirs, ...rest);
    const relative = (files) =>
      Array.from(files || [], (p) => path.relative(temp, p));
    rounds.push({
      modified: relative(compiler.modifiedFiles),
      removed: relative(compiler.removedFiles),
    });
    return result;
  };
  let error;
  const watching = compiler.watch({ aggregateTimeout: 70 }, (err, stats) => {
    if (err || stats.hasErrors())
      error = err || Error(stats.toString({ errors: true }));
  });
  async function until(fn) {
    const end = Date.now() + 10000;
    while (!fn()) {
      if (error) throw error;
      if (Date.now() > end) throw Error(JSON.stringify(rounds));
      await wait(10);
    }
  }
  function readOutput() {
    const bundle = path.join(output, "out.js");
    delete require.cache[require.resolve(bundle)];
    return require(bundle);
  }
  try {
    await until(() => rounds.length > 0);
    await wait(1000);
    assert.equal(readOutput(), "theme:before");
    const idle = rounds.slice();
    fs.writeFileSync(marker, "after");
    await until(
      () => rounds.length > idle.length && readOutput() === "theme:after",
    );
    console.log(
      JSON.stringify({
        mode,
        alternate,
        idle,
        afterEdit: readOutput(),
        adapter: adapter.constructor.name,
      }),
    );
    const changed = idle
      .slice(1)
      .filter((round) =>
        round.modified.includes("assets/" + path.basename(file)),
      ).length;
    assert.equal(idle.length, 1 + changed);
    assert.ok(idle.every((round) => round.removed.length === 0));
    return changed;
  } finally {
    await new Promise((ok, bad) => watching.close((e) => (e ? bad(e) : ok())));
    await new Promise((ok, bad) => compiler.close((e) => (e ? bad(e) : ok())));
    fs.rmSync(temp, { recursive: true, force: true });
  }
}
(async () => {
  const mode = process.argv[2];
  assert.ok(["watchpack", "native"].includes(mode));
  const expectation = Number(process.argv[3]);
  assert.equal(await trial(mode, false), 0);
  assert.equal(await trial(mode, true), expectation);
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
