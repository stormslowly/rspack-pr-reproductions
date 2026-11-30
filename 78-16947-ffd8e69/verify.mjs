import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath, pathToFileURL } from "node:url";

async function observe(core, mode) {
  const { rspack, sources } = await import(pathToFileURL(fs.realpathSync(core)).href);
  const root = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), "retained-optional-theme-"));
  const project = path.join(root, "project");
  const templates = path.join(project, "templates");
  const workspace = path.join(root, "workspace");
  const pkg = path.join(templates, "pkg");
  fs.mkdirSync(templates, { recursive: true });
  fs.mkdirSync(workspace);
  if (mode === "ordinary") fs.mkdirSync(pkg);
  else fs.symlinkSync(workspace, pkg, "dir");
  const theme = path.join(pkg, "theme");
  const entry = path.join(project, "index.js");
  const ready = path.join(project, "readiness.js");
  const artifact = path.join(project, "dist", "theme.txt");
  const oldMtime = 1600000000.125;
  fs.writeFileSync(theme, "workspace theme");
  fs.utimesSync(theme, oldMtime, oldMtime);
  fs.writeFileSync(path.join(project, "catalog.asset"), "catalog");
  fs.writeFileSync(ready, "initial");
  fs.utimesSync(ready, oldMtime, oldMtime);
  function edit(phase) {
    fs.writeFileSync(entry, 'require("./catalog.asset"); module.exports = "' + phase + '";');
  }
  edit("uses-theme");
  fs.utimesSync(entry, oldMtime, oldMtime);

  let failure;
  const builds = [];
  const compiler = rspack({
    context: project, mode: "development", devtool: false, entry: "./index.js",
    experiments: { nativeWatcher: mode !== "watchpack" }, resolve: { symlinks: false },
    output: { path: path.dirname(artifact), filename: "bundle.js" },
    module: { rules: [
      { test: /catalog\.asset$/, type: "javascript/auto", use: [fileURLToPath(new URL("./catalog-loader.cjs", import.meta.url))] },
      { test: /index\.js$/, use: [fileURLToPath(new URL("./file-loader.cjs", import.meta.url))] },
    ] },
    plugins: [{
      apply(compiler) {
        compiler.hooks.thisCompilation.tap("Theme", compilation => {
          compilation.hooks.processAssets.tap("Theme", () => {
            const table = compiler.fileTimestamps;
            const exists = table?.has(theme) ? table.get(theme) !== null : fs.existsSync(theme);
            compilation.emitAsset("theme.txt", new sources.RawSource(exists ? fs.readFileSync(theme, "utf8") : "fallback"));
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
    assert.ok(stats.compilation.missingDependencies.has(theme), "the optional directory lookup must still own the missing subscription");
    builds.push({
      fileSubscribed: stats.compilation.fileDependencies.has(theme),
      markerChanged: compiler.modifiedFiles?.has(ready),
      emitted: fs.readFileSync(artifact, "utf8"),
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
  const files = () => watching.watcher?.getInfo().fileTimeInfoEntries;
  try {
    await until(() => builds.some(row => row.fileSubscribed) && files()?.get(theme)?.timestamp === oldMtime * 1000, "initial observation");
    await delay(100);
    edit("optional-only");
    await until(() => builds.some(row => !row.fileSubscribed) && files()?.has(ready), "registration without the explicit file");
    await delay(120);
    const map = files();
    const time = map.has(theme) ? map.get(theme)?.timestamp ?? null : "unlisted";
    fs.writeFileSync(ready, "run a separate build");
    await until(() => builds.some(row => row.markerChanged && !row.fileSubscribed), "the marker rebuild");
    return { onDisk: fs.readFileSync(theme, "utf8"), timestamp: time, emitted: builds.find(row => row.markerChanged && !row.fileSubscribed).emitted };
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
  const order = [["base", "linked"], ["head", "linked"], ["head", "ordinary"], ["head", "watchpack"], ["head", "linked"], ["base", "linked"]];
  for (const [side, mode] of order) {
    const binding = fs.realpathSync(side === "base" ? base : head);
    const row = JSON.parse(execFileSync(process.execPath, [fileURLToPath(import.meta.url), "--one", core, mode], {
      env: { ...process.env, RSPACK_BINDING: binding, NAPI_RS_NATIVE_LIBRARY_PATH: binding }, encoding: "utf8", timeout: 50000,
    }));
    console.log(side, mode, JSON.stringify(row));
    const missing = side === "head" && mode === "linked";
    assert.equal(row.onDisk, "workspace theme");
    assert.equal(row.timestamp, missing ? null : 1600000000125);
    assert.equal(row.emitted, missing ? "fallback" : "workspace theme");
  }
}
