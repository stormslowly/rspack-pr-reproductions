import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath, pathToFileURL } from "node:url";

async function observe(core, mode) {
  const { rspack, sources } = await import(pathToFileURL(fs.realpathSync(core)).href);
  const root = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), "moved-template-package-"));
  const templates = path.join(root, "templates");
  const physical = path.join(root, "workspace-packages");
  const packages = path.join(templates, "packages");
  const docs = path.join(packages, "docs");
  const views = path.join(docs, "views");
  const nested = path.join(views, "nested");
  const theme = path.join(nested, "theme.txt");
  const signals = path.join(root, "signals");
  const entry = path.join(root, "index.js");
  const marker = path.join(signals, "marker.js");
  const dist = path.join(root, "dist");
  fs.mkdirSync(templates);
  if (mode === "linked") {
    fs.mkdirSync(physical);
    fs.symlinkSync(physical, packages, "dir");
  }
  fs.mkdirSync(nested, { recursive: true });
  fs.mkdirSync(signals);
  for (const file of [marker, theme]) {
    fs.writeFileSync(file, "initial");
    fs.utimesSync(file, 1600000000.125, 1600000000.125);
  }
  const editEntry = phase => fs.writeFileSync(entry, 'module.exports = "' + phase + '";');
  editEntry("phase-one");
  fs.utimesSync(entry, 1600000000.125, 1600000000.125);

  let failure;
  const builds = [];
  const compiler = rspack({
    context: root, mode: "development", devtool: false, entry: "./index.js",
    experiments: { nativeWatcher: mode !== "watchpack" },
    output: { path: dist, filename: "bundle.js" },
    module: { rules: [{ test: /index\.js$/, use: [fileURLToPath(new URL("./views-loader.cjs", import.meta.url))] }] },
    plugins: [{
      apply(compiler) {
        compiler.hooks.thisCompilation.tap("ViewIndex", compilation => {
          compilation.hooks.processAssets.tap("ViewIndex", () => {
            const times = compiler.fileTimestamps;
            const found = times ? typeof times.get(theme)?.timestamp === "number" : fs.existsSync(theme);
            const files = found ? ["theme.txt"] : [];
            compilation.emitAsset("views.json", new sources.RawSource(JSON.stringify(files)));
          });
        });
      },
    }],
  });
  const watching = compiler.watch({ aggregateTimeout: 15, followSymlinks: false }, (err, stats) => {
    if (err || stats.hasErrors()) {
      failure = err ?? new Error(stats.toString({ errors: true }));
      return;
    }
    assert.ok(stats.compilation.contextDependencies.has(templates));
    assert.ok(!stats.compilation.fileDependencies.has(theme));
    builds.push({
      childSubscribed: stats.compilation.contextDependencies.has(views),
      markerReported: compiler.modifiedFiles?.has(marker) ?? false,
      phaseTwo: fs.readFileSync(path.join(dist, "bundle.js"), "utf8").includes('"phase-two"'),
      files: JSON.parse(fs.readFileSync(path.join(dist, "views.json"), "utf8")),
    });
  });
  async function until(predicate, label) {
    const end = Date.now() + 15000;
    while (!predicate()) {
      if (failure) throw failure;
      assert.ok(Date.now() < end, "Timed out waiting for " + label);
      await delay(10);
    }
  }
  const info = () => watching.watcher?.getInfo();
  try {
    await until(() => builds.some(b => b.childSubscribed) && info()?.fileTimeInfoEntries.get(theme)?.timestamp === 1600000000125,
      "initial context scan");
    await delay(120);
    fs.renameSync(mode === "direct" ? views : docs, path.join(root, "archived"));
    editEntry("phase-two");
    await until(() => builds.some(b => b.phaseTwo && !b.childSubscribed) && info()?.fileTimeInfoEntries.has(marker),
      "the watch cycle that withdraws the nested context");
    await delay(150);
    const state = info();
    const timestamp = state.fileTimeInfoEntries.get(theme)?.timestamp ?? null;
    const nestedListed = state.contextTimeInfoEntries.has(nested);
    fs.writeFileSync(marker, "run a separate rebuild");
    await until(() => builds.some(b => b.markerReported && !b.childSubscribed), "a rebuild from the new marker");
    assert.equal(fs.existsSync(theme), false);
    return { onDisk: false, timestamp, nestedListed, manifest: builds.find(b => b.markerReported && !b.childSubscribed).files };
  } finally {
    await new Promise((ok, bad) => watching.close(err => err ? bad(err) : ok()));
    await new Promise((ok, bad) => compiler.close(err => err ? bad(err) : ok()));
    fs.rmSync(root, { recursive: true, force: true });
  }
}

if (process.argv[2] === "--one") {
  console.log(JSON.stringify(await observe(process.argv[3], process.argv[4])));
} else {
  const [base = "base/rspack.linux-x64-gnu.node", head = "head/rspack.linux-x64-gnu.node", core = "package/dist/index.js"] = process.argv.slice(2);
  const order = [["base", "ordinary"], ["head", "ordinary"], ["head", "direct"], ["head", "watchpack"], ["base", "linked"], ["head", "linked"], ["head", "ordinary"], ["base", "ordinary"]];
  for (const [side, mode] of order) {
    const binding = fs.realpathSync(side === "base" ? base : head);
    const row = JSON.parse(execFileSync(process.execPath, [fileURLToPath(import.meta.url), "--one", core, mode], {
      env: { ...process.env, RSPACK_BINDING: binding, NAPI_RS_NATIVE_LIBRARY_PATH: binding }, encoding: "utf8", timeout: 60000,
    }));
    console.log(side, mode, JSON.stringify(row));
    const stale = side === "head" && (mode === "ordinary" || mode === "linked");
    assert.equal(row.timestamp, stale ? 1600000000125 : null);
    assert.equal(row.nestedListed, stale);
    assert.deepEqual(row.manifest, stale ? ["theme.txt"] : []);
  }
}
