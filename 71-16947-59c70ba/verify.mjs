import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath, pathToFileURL } from "node:url";

async function observe(corePath, mode) {
  const { rspack, sources } = await import(pathToFileURL(fs.realpathSync(corePath)).href);
  const root = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), "optional-template-"));
  const project = path.join(root, "app");
  const templates = path.join(project, "templates");
  const dependency = path.join(templates, "pkg");
  const external = path.join(root, "workspace-package");
  const signals = path.join(project, "signals");
  fs.mkdirSync(templates, { recursive: true });
  fs.mkdirSync(signals);
  fs.mkdirSync(external);
  fs.symlinkSync(external, dependency, "dir");
  const theme = path.join(dependency, "theme");
  const physical = path.join(external, "theme");
  const marker = path.join(signals, "ready");
  const entry = path.join(project, "index.js");
  const dist = path.join(project, "dist");
  const asset = path.join(dist, "templates.json");
  const old = 1600000000;
  for (const file of [physical, marker]) {
    fs.writeFileSync(file, "initial");
    fs.utimesSync(file, old, old);
  }
  function edit(stage) {
    const optional = stage.startsWith("optional-dir") ? 'try { require("./templates/pkg/theme"); } catch {}\n' : "";
    fs.writeFileSync(entry, optional + 'module.exports = "' + stage + '";\n');
  }
  edit(mode === "no-history" ? "first-parent" : "explicit-file");
  fs.utimesSync(entry, old, old);
  let failure;
  const builds = [];
  const compiler = rspack({
    mode: "development", context: project, entry: "./index.js", devtool: false,
    output: { path: dist, filename: "bundle.js" },
    module: { rules: [{ test: /index\.js$/, use: [fileURLToPath(new URL("./template-loader.cjs", import.meta.url))] }] },
    resolve: { symlinks: false }, experiments: { nativeWatcher: true },
    plugins: [{
      apply(compiler) {
        compiler.hooks.thisCompilation.tap("TemplateManifest", compilation => {
          compilation.hooks.processAssets.tap("TemplateManifest", () => {
            const files = compiler.fileTimestamps;
            const contexts = compiler.contextTimestamps;
            const file = files?.has(theme) ? files.get(theme)?.timestamp ?? null : "unlisted";
            const content = { file, contextMissing: contexts?.has(theme) && contexts.get(theme) === null,
              templates: typeof file === "number" ? ["theme"] : [] };
            compilation.emitAsset("templates.json", new sources.RawSource(JSON.stringify(content)));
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
    const bundle = fs.readFileSync(path.join(dist, "bundle.js"), "utf8");
    if (bundle.includes("optional-dir")) {
      assert.ok(stats.compilation.contextDependencies.has(theme));
      assert.ok(stats.compilation.missingDependencies.has(theme), "the failed optional import must register this logical path");
    }
    builds.push({ bundle, manifest: JSON.parse(fs.readFileSync(asset, "utf8")),
      markerChanged: compiler.modifiedFiles?.has(marker) ?? false });
  });
  async function until(predicate, label) {
    const end = Date.now() + 15000;
    while (!predicate()) {
      if (failure) throw failure;
      assert.ok(Date.now() < end, "Timed out waiting for " + label);
      await delay(10);
    }
  }
  function fileMap() { return watching.watcher?.getInfo().fileTimeInfoEntries; }
  try {
    if (mode === "no-history") {
      await until(() => fileMap()?.get(dependency)?.timestamp !== undefined, "the initial scan of the directory link");
      assert.ok(!fileMap().has(theme));
    } else {
      await until(() => fileMap()?.get(theme)?.timestamp === old * 1000, "the initial explicit file observation");
    }
    await delay(80);
    edit("parent-only");
    await until(() => builds.some(row => row.bundle.includes("parent-only")) && fileMap()?.has(marker), "the parent-only watch");
    await delay(80);
    fs.writeFileSync(marker, "confirm second watch");
    await until(() => builds.some(row => row.markerChanged && row.bundle.includes("parent-only")), "a change on the newly watched marker");
    await delay(80);
    fs.unlinkSync(physical);
    edit("optional-dir-3");
    await until(() => builds.some(row => row.bundle.includes("optional-dir-3")) &&
      watching.watcher?.getInfo().contextTimeInfoEntries.has(theme), "the missing/context subscriptions");
    await delay(100);
    edit("optional-dir-4");
    await until(() => builds.some(row => row.bundle.includes("optional-dir-4")), "rebuild with the missing template");
    assert.equal(fs.existsSync(theme), false);
    return { onDisk: false, manifest: builds.find(row => row.bundle.includes("optional-dir-4")).manifest };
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
  for (const [side, mode] of [["base", "linked"], ["head", "linked"], ["head", "no-history"], ["head", "linked"], ["base", "linked"]]) {
    const binding = fs.realpathSync(side === "base" ? base : head);
    const result = JSON.parse(execFileSync(process.execPath, [fileURLToPath(import.meta.url), "--one", core, mode], {
      env: { ...process.env, RSPACK_BINDING: binding, NAPI_RS_NATIVE_LIBRARY_PATH: binding }, encoding: "utf8", timeout: 60000,
    }));
    console.log(side, mode, JSON.stringify(result));
    assert.equal(result.manifest.contextMissing, true);
    const stale = side === "head" && mode === "linked";
    assert.equal(result.manifest.file, stale ? 1600000000000 : null);
    assert.deepEqual(result.manifest.templates, stale ? ["theme"] : []);
  }
}
