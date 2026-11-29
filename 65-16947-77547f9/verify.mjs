import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath, pathToFileURL } from "node:url";

async function observe(core) {
  const { rspack, sources } = await import(pathToFileURL(core).href);
  const root = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), "template-context-"));
  const parent = path.join(root, "templates");
  const template = path.join(parent, "mobile");
  const ready = path.join(parent, "ready.txt");
  const entry = path.join(root, "index.js");
  const dist = path.join(root, "dist");
  const mtime = 1600000000;
  const writeEntry = n => fs.writeFileSync(entry, "module.exports = " + n);
  fs.mkdirSync(template, { recursive: true });
  fs.writeFileSync(ready, "unchanged");
  fs.utimesSync(ready, mtime, mtime);
  writeEntry(1);
  fs.utimesSync(entry, mtime, mtime);
  let replaced = false;
  let failure;
  const builds = [];
  const compiler = rspack({
    mode: "development", context: root, entry: "./index.js", devtool: false,
    output: { path: dist, filename: "bundle.js" },
    experiments: { nativeWatcher: true },
    module: { rules: [{ test: /index\.js$/, use: [fileURLToPath(new URL("./templates-loader.cjs", import.meta.url))] }] },
    plugins: [{
      apply(compiler) {
        compiler.hooks.thisCompilation.tap("TemplateIndex", compilation => {
          compilation.hooks.processAssets.tap("TemplateIndex", () => {
            const timestamp = compiler.fileTimestamps?.get(template)?.timestamp;
            const list = typeof timestamp === "number" ? [path.basename(template)] : [];
            compilation.emitAsset("templates.json", new sources.RawSource(JSON.stringify(list)));
          });
        });
        compiler.hooks.afterEmit.tap("InstallGeneratedTemplate", () => {
          if (replaced) return;
          replaced = true;
          fs.rmdirSync(template);
          fs.writeFileSync(template, "mobile template");
          fs.utimesSync(template, mtime, mtime);
          fs.utimesSync(parent, mtime, mtime);
        });
      },
    }],
  });
  async function until(predicate, description) {
    const deadline = Date.now() + 12000;
    while (!predicate()) {
      if (failure) throw failure;
      assert.ok(Date.now() < deadline, "Timed out waiting for " + description + "; builds=" + JSON.stringify(builds));
      await delay(10);
    }
  }
  const watching = compiler.watch({ aggregateTimeout: 10 }, (err, stats) => {
    if (err || stats.hasErrors()) {
      failure = err ?? new Error(stats.toString({ errors: true }));
      return;
    }
    assert.ok(stats.compilation.contextDependencies.has(parent));
    assert.ok(!stats.compilation.fileDependencies.has(template));
    builds.push({
      explicitChild: stats.compilation.contextDependencies.has(template),
      manifest: JSON.parse(fs.readFileSync(path.join(dist, "templates.json"), "utf8")),
    });
  });
  try {
    const info = () => watching.watcher?.getInfo();
    await until(() => builds.some(b => b.explicitChild) && info()?.contextTimeInfoEntries.has(template) &&
      info()?.fileTimeInfoEntries.get(ready)?.timestamp === mtime * 1000,
      "the first watch, registered from the build that saw a directory");
    await delay(100);
    writeEntry(2);
    await until(() => builds.some(b => !b.explicitChild) &&
      info()?.contextTimeInfoEntries.has(parent) && !info()?.contextTimeInfoEntries.has(template),
      "the updated watch with just the parent context");
    await delay(100);
    const table = info().fileTimeInfoEntries;
    const record = table.has(template) ? table.get(template)?.timestamp ?? null : "no-key";
    const previousBuilds = builds.length;
    writeEntry(3);
    await until(() => builds.length > previousBuilds, "a rebuild from an unrelated entry edit");
    const result = {
      fileMtime: fs.statSync(template).mtimeMs,
      snapshot: record,
      manifest: builds.at(-1).manifest,
    };
    assert.equal(result.fileMtime, 1600000000000);
    return result;
  } finally {
    await new Promise((ok, bad) => watching.close(err => err ? bad(err) : ok()));
    await new Promise((ok, bad) => compiler.close(err => err ? bad(err) : ok()));
    fs.rmSync(root, { recursive: true, force: true });
  }
}

if (process.argv[2] === "--one") {
  console.log(JSON.stringify(await observe(path.resolve(process.argv[3]))));
} else {
  const [base = "base/rspack.linux-x64-gnu.node", head = "head/rspack.linux-x64-gnu.node",
    core = "package/dist/index.js"] = process.argv.slice(2);
  const self = fileURLToPath(import.meta.url);
  for (const side of ["base", "head", "head", "base"]) {
    const binding = fs.realpathSync(side === "base" ? base : head);
    const result = JSON.parse(execFileSync(process.execPath, [self, "--one", path.resolve(core)], {
      env: { ...process.env, RSPACK_BINDING: binding, NAPI_RS_NATIVE_LIBRARY_PATH: binding },
      encoding: "utf8", timeout: 45000,
    }));
    console.log(side, JSON.stringify(result));
    assert.equal(result.snapshot, side === "base" ? 1600000000000 : "no-key");
    assert.deepEqual(result.manifest, side === "base" ? ["mobile"] : []);
  }
}
