import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath, pathToFileURL } from "node:url";

async function observe(core, kind) {
  const { rspack, sources } = await import(pathToFileURL(fs.realpathSync(core)).href);
  const root = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), "linked-templates-"));
  const project = path.join(root, "project");
  const context = path.join(project, "templates");
  const shared = path.join(root, "workspace-templates");
  const entry = path.join(project, "index.js");
  const template = path.join(context, "page.html");
  const output = path.join(root, "dist", "home.html");
  fs.mkdirSync(project);
  fs.mkdirSync(shared);
  fs.writeFileSync(entry, "module.exports = 1;");
  fs.writeFileSync(path.join(shared, "page.html"), "workspace page");
  fs.utimesSync(entry, 1600000000.125, 1600000000.125);

  let failure;
  const builds = [];
  const compiler = rspack({
    context: project, mode: "development", entry: "./index.js", devtool: false,
    experiments: { nativeWatcher: true }, output: { path: path.dirname(output), filename: "bundle.js" },
    plugins: [{ apply(compiler) {
      compiler.hooks.thisCompilation.tap("OptionalTemplates", compilation => {
        compilation.contextDependencies.add(context);
        compilation.hooks.processAssets.tap("OptionalTemplates", () => {
          const times = compiler.contextTimestamps;
          const present = times?.has(context) ? times.get(context) !== null : fs.existsSync(context);
          const content = present ? fs.readFileSync(template, "utf8") : "fallback";
          compilation.emitAsset("home.html", new sources.RawSource(content));
        });
      });
    } }],
  });
  const watching = compiler.watch({ aggregateTimeout: 10, followSymlinks: false }, (error, stats) => {
    if (error || stats.hasErrors()) { failure = error ?? new Error(stats.toString({ errors: true })); return; }
    assert.ok(stats.compilation.contextDependencies.has(context));
    builds.push({ contextChanged: compiler.modifiedFiles?.has(context), entryChanged: compiler.modifiedFiles?.has(entry) });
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
    await until(() => builds.length > 0 && watching.watcher?.getInfo().contextTimeInfoEntries.get(context) === null, "the absent directory subscription");
    await delay(160);
    assert.equal(fs.readFileSync(output, "utf8"), "fallback");
    const initial = builds.length;
    if (kind === "link") fs.symlinkSync(shared, context, "dir");
    else fs.renameSync(shared, context);
    await until(() => builds.slice(initial).some(row => row.contextChanged), "the rebuild for the directory appearance");
    await delay(160);
    const info = watching.watcher.getInfo();
    const disk = fs.readFileSync(template, "utf8");
    const entryValue = info.contextTimeInfoEntries.get(context);
    assert.notEqual(entryValue, undefined);
    const directory = entryValue === null ? "null" : "present";
    const childListed = info.fileTimeInfoEntries.has(template);
    const onAppearance = fs.readFileSync(output, "utf8");
    const beforeEdit = builds.length;
    fs.writeFileSync(entry, "module.exports = 2;");
    await until(() => builds.slice(beforeEdit).some(row => row.entryChanged), "the independent source rebuild");
    return { disk, directory, childListed, onAppearance, afterEdit: fs.readFileSync(output, "utf8") };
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
  const trials = [["base", "link"], ["head", "link"], ["head", "real"], ["head", "link"], ["base", "link"]];
  for (const [side, mode] of trials) {
    const binding = fs.realpathSync(side === "base" ? base : head);
    const row = JSON.parse(execFileSync(process.execPath, [fileURLToPath(import.meta.url), "--one", core, mode], {
      env: { ...process.env, RSPACK_BINDING: binding, NAPI_RS_NATIVE_LIBRARY_PATH: binding },
      encoding: "utf8", timeout: 45000,
    }));
    console.log(side, mode, JSON.stringify(row));
    const missed = side === "head" && mode === "link";
    assert.equal(row.disk, "workspace page");
    assert.equal(row.directory, missed ? "null" : "present");
    assert.equal(row.childListed, !missed);
    assert.equal(row.onAppearance, missed ? "fallback" : "workspace page");
    assert.equal(row.afterEdit, row.onAppearance);
  }
}
