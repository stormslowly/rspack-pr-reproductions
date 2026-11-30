import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath, pathToFileURL } from "node:url";

async function observe(core, keepChild, native) {
  const { rspack, sources } = await import(pathToFileURL(fs.realpathSync(core)).href);
  const root = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), "template-scope-"));
  const parent = path.join(root, "templates");
  const child = path.join(parent, "partials");
  const file = path.join(child, "item.txt");
  const entry = path.join(root, "index.js");
  const dist = path.join(root, "dist");
  const manifest = path.join(dist, "partials.json");
  fs.mkdirSync(child, { recursive: true });
  fs.writeFileSync(file, "template");
  fs.utimesSync(file, 1600000000.125, 1600000000.125);
  const edit = stage => fs.writeFileSync(entry, 'module.exports = "' + stage + '";\n');
  edit("child-use");
  fs.utimesSync(entry, 1600000000.125, 1600000000.125);

  let cached;
  let readAt;
  let failure;
  let finalSafeTime;
  const builds = [];
  const compiler = rspack({
    mode: "development", devtool: false, context: root, entry: "./index.js",
    output: { path: dist, filename: "bundle.js" }, experiments: { nativeWatcher: native },
    module: { rules: [{ test: /index\.js$/, use: [{
      loader: fileURLToPath(new URL("./scope-loader.cjs", import.meta.url)), options: { keepChild },
    }] }] },
    plugins: [{
      apply(compiler) {
        compiler.hooks.thisCompilation.tap("Partials", compilation => {
          compilation.hooks.processAssets.tap("Partials", () => {
            const source = fs.readFileSync(entry, "utf8");
            if (!source.includes("-use")) return;
            const safe = compiler.contextTimestamps?.get(child)?.safeTime;
            if (!cached || safe === undefined || safe >= readAt) {
              readAt = Date.now();
              cached = fs.readdirSync(child).sort();
            }
            if (source.includes("parent-use")) finalSafeTime = safe;
            compilation.emitAsset("partials.json", new sources.RawSource(JSON.stringify(cached)));
          });
        });
      },
    }],
  });
  const watching = compiler.watch({ aggregateTimeout: 10, followSymlinks: false }, (err, stats) => {
    if (err || stats.hasErrors()) {
      failure = err ?? new Error(stats.toString({ errors: true }));
      return;
    }
    const bundle = fs.readFileSync(path.join(dist, "bundle.js"), "utf8");
    assert.ok(stats.compilation.missingDependencies.has(path.join(child, "local.txt")));
    if (bundle.includes('"parent-')) {
      assert.ok(stats.compilation.contextDependencies.has(parent));
      assert.equal(stats.compilation.contextDependencies.has(child), keepChild);
    }
    builds.push({ bundle, childChanged: compiler.modifiedFiles?.has(child) ?? false });
  });
  async function until(predicate, label) {
    const end = Date.now() + 16000;
    while (!predicate()) {
      if (failure) throw failure;
      assert.ok(Date.now() < end, "Timed out waiting for " + label);
      await delay(10);
    }
  }
  function table() { return watching.watcher?.getInfo().contextTimeInfoEntries; }
  function built(stage) { return builds.some(row => row.bundle.includes('"' + stage + '"')); }
  try {
    await until(() => built("child-use") && table()?.has(child), "the initial child watch");
    assert.deepEqual(JSON.parse(fs.readFileSync(manifest, "utf8")), ["item.txt"]);
    const cachedAt = readAt;
    await delay(2100);
    edit("child-deferred");
    await until(() => built("child-deferred") && table()?.has(child), "the deferred build");
    await delay(100);
    const previousBuilds = builds.length;
    fs.unlinkSync(file);
    await until(() => builds.slice(previousBuilds).some(row => row.childChanged) && table()?.get(child)?.safeTime >= cachedAt,
      "a real removal reported by the child watcher");
    const before = table().get(child).safeTime;
    edit("parent-deferred");
    await until(() => built("parent-deferred") && table()?.has(parent) && table()?.has(child), "the parent scope");
    await delay(150);
    const after = table().get(child).safeTime;
    edit("parent-use");
    await until(() => built("parent-use"), "the build that requests the cached manifest again");
    assert.deepEqual(fs.readdirSync(child), []);
    return { cachedAt, before, after, finalSafeTime, manifest: JSON.parse(fs.readFileSync(manifest, "utf8")) };
  } finally {
    await new Promise((ok, bad) => watching.close(err => err ? bad(err) : ok()));
    await new Promise((ok, bad) => compiler.close(err => err ? bad(err) : ok()));
    fs.rmSync(root, { recursive: true, force: true });
  }
}

if (process.argv[2] === "--one") {
  console.log(JSON.stringify(await observe(process.argv[3], process.argv[4] === "keep-child", process.argv[4] !== "watchpack")));
} else {
  const [base = "base/rspack.linux-x64-gnu.node", head = "head/rspack.linux-x64-gnu.node", core = "package/dist/index.js"] = process.argv.slice(2);
  for (const [side, mode] of [["base", "replace"], ["head", "replace"], ["head", "keep-child"], ["head", "watchpack"], ["head", "replace"], ["base", "replace"]]) {
    const binding = fs.realpathSync(side === "base" ? base : head);
    const result = JSON.parse(execFileSync(process.execPath, [fileURLToPath(import.meta.url), "--one", core, mode], {
      env: { ...process.env, RSPACK_BINDING: binding, NAPI_RS_NATIVE_LIBRARY_PATH: binding }, encoding: "utf8", timeout: 65000,
    }));
    console.log(side, mode, JSON.stringify(result));
    assert.ok(result.before >= result.cachedAt);
    const stale = side === "head" && mode === "replace";
    if (stale) assert.equal(result.finalSafeTime, 0);
    else assert.ok(result.finalSafeTime >= result.before);
    assert.deepEqual(result.manifest, stale ? ["item.txt"] : []);
  }
}
