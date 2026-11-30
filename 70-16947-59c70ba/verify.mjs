import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath, pathToFileURL } from "node:url";

async function observe(core, transient) {
  const { rspack, sources } = await import(pathToFileURL(fs.realpathSync(core)).href);
  const root = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), "optional-routes-"));
  const templates = path.join(root, "templates");
  const optional = path.join(templates, "optional");
  const entry = path.join(root, "index.js");
  const output = path.join(root, "dist");
  const asset = path.join(output, "routes.json");
  const prefix = path.join(root, "locales", "generated-");
  const candidates = Array.from({ length: 1200 }, (_, i) => prefix + i);
  const old = 1600000000;
  fs.mkdirSync(templates);
  function writeEntry(revision) {
    fs.writeFileSync(entry, 'try { require("./templates/optional"); } catch {}\nmodule.exports = ' + revision + ';\n');
  }
  writeEntry(1);
  fs.utimesSync(entry, old, old);
  fs.utimesSync(templates, old, old);

  let initialEmit = true;
  let checked = 0;
  let failure;
  const builds = [];
  const compiler = rspack({
    mode: "development", context: root, entry: "./index.js", devtool: false,
    output: { path: output, filename: "bundle.js" }, experiments: { nativeWatcher: true },
    plugins: [{
      apply(compiler) {
        compiler.hooks.thisCompilation.tap("OptionalRoutes", compilation => {
          compilation.hooks.processAssets.tap("OptionalRoutes", () => {
            compilation.contextDependencies.add(optional);
            compilation.missingDependencies.addAll(candidates);
            const directories = compiler.contextTimestamps;
            const files = compiler.fileTimestamps;
            const enabled = directories?.has(optional)
              ? directories.get(optional) !== null : fs.existsSync(optional);
            const status = {
              enabled,
              fileEntry: files?.has(optional) ? (files.get(optional) === null ? "null" : "present") : "unlisted",
            };
            compilation.emitAsset("routes.json", new sources.RawSource(JSON.stringify(status)));
          });
        });
        compiler.hooks.afterEmit.tap("GenerateOptionalDirectory", () => {
          if (!initialEmit) return;
          initialEmit = false;
          if (transient) {
            fs.mkdirSync(optional);
            fs.utimesSync(templates, old, old);
          }
        });
      },
    }],
  });
  const watching = compiler.watch({
    aggregateTimeout: 10,
    ignored(file) {
      if (file.startsWith(prefix)) checked++;
      return false;
    },
  }, (err, stats) => {
    if (err || stats.hasErrors()) {
      failure = err ?? new Error(stats.toString({ errors: true }));
      return;
    }
    assert.ok(stats.compilation.contextDependencies.has(optional));
    assert.ok(stats.compilation.missingDependencies.has(optional), "resolver must record the failed import");
    const bundle = fs.readFileSync(path.join(output, "bundle.js"), "utf8");
    builds.push({ bundle, route: JSON.parse(fs.readFileSync(asset, "utf8")) });
  });
  async function until(predicate, label) {
    const end = Date.now() + 15000;
    while (!predicate()) {
      if (failure) throw failure;
      assert.ok(Date.now() < end, "Timed out waiting for " + label);
      await delay(2);
    }
  }
  try {
    await until(() => checked >= 16, "the missing-dependency batch");
    const removedAt = checked;
    if (transient) {
      assert.ok(removedAt < candidates.length, "directory must disappear before registration finishes");
      fs.rmdirSync(optional);
      fs.utimesSync(templates, old, old);
    }
    await until(() => checked >= candidates.length && watching.watcher?.getInfo().contextTimeInfoEntries.has(optional),
      "the new directory subscription and the complete batch");
    await delay(150);
    writeEntry(2);
    await until(() => builds.some(build => build.bundle.includes("module.exports = 2;")), "the first source rebuild");
    const first = builds.find(build => build.bundle.includes("module.exports = 2;")).route;
    await delay(500);
    const idle = JSON.parse(fs.readFileSync(asset, "utf8"));
    assert.equal(fs.existsSync(optional), false);
    return { removedAt, existsOnDisk: false, first, idle };
  } finally {
    await new Promise((ok, bad) => watching.close(err => err ? bad(err) : ok()));
    await new Promise((ok, bad) => compiler.close(err => err ? bad(err) : ok()));
    fs.rmSync(root, { recursive: true, force: true });
  }
}

if (process.argv[2] === "--one") {
  console.log(JSON.stringify(await observe(process.argv[3], process.argv[4] !== "always-missing")));
} else {
  const [base = "base/rspack.linux-x64-gnu.node", head = "head/rspack.linux-x64-gnu.node", core = "package/dist/index.js"] = process.argv.slice(2);
  for (const [side, mode] of [["base", "transient"], ["head", "transient"], ["head", "always-missing"], ["head", "transient"], ["base", "transient"]]) {
    const binding = fs.realpathSync(side === "base" ? base : head);
    const result = JSON.parse(execFileSync(process.execPath, [fileURLToPath(import.meta.url), "--one", core, mode], {
      env: { ...process.env, RSPACK_BINDING: binding, NAPI_RS_NATIVE_LIBRARY_PATH: binding }, encoding: "utf8", timeout: 45000,
    }));
    console.log(side, mode, JSON.stringify(result));
    const incorrectlyPresent = side === "head" && mode === "transient";
    for (const record of [result.first, result.idle]) {
      assert.equal(record.enabled, incorrectlyPresent);
      assert.equal(record.fileEntry, incorrectlyPresent ? "present" : "null");
    }
  }
}
