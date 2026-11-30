import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath, pathToFileURL } from "node:url";

async function observe(core, timing) {
  const { rspack, sources } = await import(pathToFileURL(fs.realpathSync(core)).href);
  const root = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), "template-startup-"));
  const project = path.join(root, "project");
  const context = path.join(project, "templates");
  const pages = path.join(context, "pages");
  const template = path.join(pages, "home.html");
  const entry = path.join(project, "index.js");
  const asset = path.join(root, "dist", "home.html");
  fs.mkdirSync(pages, { recursive: true });
  fs.writeFileSync(entry, "module.exports = 1;");
  fs.writeFileSync(template, "version-1");
  const old = 1600000000.125;
  for (const item of [entry, template, pages, context, project]) fs.utimesSync(item, old, old);
  // Let directory birthtimes fall outside even the coarsest startup accuracy.
  await delay(2150);

  let edited = false;
  let failure;
  const builds = [];
  function saveTemplate() {
    fs.writeFileSync(template, "version-2");
    edited = true;
  }
  const compiler = rspack({
    context: project, mode: "development", entry: "./index.js", devtool: false,
    experiments: { nativeWatcher: true }, output: { path: path.dirname(asset), filename: "bundle.js" },
    plugins: [{ apply(compiler) {
      compiler.hooks.thisCompilation.tap("Templates", compilation => {
        compilation.contextDependencies.add(context);
        compilation.hooks.processAssets.tap("Templates", () => {
          compilation.emitAsset("home.html", new sources.RawSource(fs.readFileSync(template, "utf8")));
        });
      });
      if (timing === "before") {
        compiler.hooks.afterEmit.tap("SaveBeforeWatch", () => { if (!edited) saveTemplate(); });
      }
    } }],
  });
  const watching = compiler.watch({
    aggregateTimeout: 10, followSymlinks: false,
    ignored(file) {
      // The callback only fixes the instant of a real write in the initial scan.
      if (timing === "during" && file === template && !edited) saveTemplate();
      return false;
    },
  }, (error, stats) => {
    if (error || stats.hasErrors()) { failure = error ?? new Error(stats.toString({ errors: true })); return; }
    assert.ok(stats.compilation.contextDependencies.has(context));
    assert.ok(!stats.compilation.fileDependencies.has(template));
    builds.push({ content: fs.readFileSync(asset, "utf8"), entryChanged: compiler.modifiedFiles?.has(entry) ?? false });
  });
  async function until(predicate, label) {
    const deadline = Date.now() + 12000;
    while (!predicate()) {
      if (failure) throw failure;
      assert.ok(Date.now() < deadline, "Timed out waiting for " + label);
      await delay(10);
    }
  }
  try {
    await until(() => builds.length > 0 && edited && watching.watcher?.getInfo().fileTimeInfoEntries.has(template), "the edit and the registered template");
    await delay(650);
    const disk = fs.readFileSync(template, "utf8");
    const beforeMarker = fs.readFileSync(asset, "utf8");
    const timestamp = watching.watcher.getInfo().fileTimeInfoEntries.get(template)?.timestamp;
    const timestampMatches = Math.abs(timestamp - fs.statSync(template).mtimeMs) < 2;
    fs.writeFileSync(entry, "module.exports = 2;");
    await until(() => builds.some(row => row.entryChanged), "the independent entry edit");
    return { disk, beforeMarker, timestampMatches, afterMarker: fs.readFileSync(asset, "utf8") };
  } finally {
    await new Promise((ok, fail) => watching.close(error => error ? fail(error) : ok()));
    await new Promise((ok, fail) => compiler.close(error => error ? fail(error) : ok()));
    fs.rmSync(root, { recursive: true, force: true });
  }
}
if (process.argv[2] === "--one") {
  console.log(JSON.stringify(await observe(process.argv[3], process.argv[4])));
} else {
  const [base = "base/rspack.linux-x64-gnu.node", head = "head/rspack.linux-x64-gnu.node", core = "package/dist/index.js"] = process.argv.slice(2);
  const trials = [["base", "during"], ["head", "during"], ["head", "before"], ["head", "during"], ["base", "during"]];
  for (const [side, mode] of trials) {
    const binding = fs.realpathSync(side === "base" ? base : head);
    const row = JSON.parse(execFileSync(process.execPath, [fileURLToPath(import.meta.url), "--one", core, mode], {
      env: { ...process.env, RSPACK_BINDING: binding, NAPI_RS_NATIVE_LIBRARY_PATH: binding },
      encoding: "utf8", timeout: 45000,
    }));
    console.log(side, mode, JSON.stringify(row));
    const missed = side === "head" && mode === "during";
    assert.equal(row.disk, "version-2");
    assert.equal(row.beforeMarker, missed ? "version-1" : "version-2");
    assert.equal(row.timestampMatches, !missed);
    assert.equal(row.afterMarker, "version-2");
  }
}
