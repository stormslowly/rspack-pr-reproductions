import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath, pathToFileURL } from "node:url";

const self = fileURLToPath(import.meta.url);

async function observe(core, native) {
  const { rspack, sources } = await import(pathToFileURL(core).href);
  const project = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), "watched-theme-"));
  const templates = path.join(project, "templates");
  const theme = path.join(templates, "theme");
  const ready = path.join(templates, "readme.txt");
  const entry = path.join(project, "index.js");
  const output = path.join(project, "dist");
  const asset = path.join(output, "theme.css");
  const oldTime = 1600000000;
  fs.mkdirSync(theme, { recursive: true });
  fs.writeFileSync(ready, "watch ready");
  fs.writeFileSync(entry, "module.exports = 1;");
  for (const file of [entry, ready]) fs.utimesSync(file, oldTime, oldTime);

  let switched = false;
  let edited = false;
  let failure;
  const builds = [];
  const compiler = rspack({
    mode: "development", devtool: false, context: project, entry: "./index.js",
    output: { path: output, filename: "bundle.js" },
    module: { rules: [{ test: /index\.js$/, use: [fileURLToPath(new URL("./theme-loader.cjs", import.meta.url))] }] },
    experiments: { nativeWatcher: native },
    plugins: [{
      apply(compiler) {
        compiler.hooks.thisCompilation.tap("ThemeAsset", compilation => {
          compilation.hooks.processAssets.tap("ThemeAsset", () => {
            const record = compiler.fileTimestamps?.get(theme);
            let css = "fallback";
            if (record !== null) {
              const stat = fs.statSync(theme, { throwIfNoEntry: false });
              if (stat?.isFile()) css = fs.readFileSync(theme, "utf8");
              if (stat?.isDirectory()) css = "directory theme";
            }
            compilation.emitAsset("theme.css", new sources.RawSource(css));
            if (edited) {
              builds.push({
                fileEntry: record === null ? "null" : record === undefined ? "unlisted" : "present",
                editReported: (compiler.modifiedFiles?.has(templates) ?? false) || (compiler.modifiedFiles?.has(theme) ?? false),
                fileOnDisk: fs.readFileSync(theme, "utf8"),
                asset: css,
              });
            }
          });
        });
        compiler.hooks.afterEmit.tap("InstallPrebuiltTheme", () => {
          if (switched) return;
          switched = true;
          fs.rmdirSync(theme);
          fs.writeFileSync(theme, "compiled-v1");
          fs.utimesSync(theme, oldTime, oldTime);
          fs.utimesSync(templates, oldTime, oldTime);
        });
      },
    }],
  });
  let outputSeen = false;
  const watching = compiler.watch({ aggregateTimeout: 25 }, (err, stats) => {
    if (err || stats.hasErrors()) failure = err ?? new Error(stats.toString({ errors: true }));
    if (edited && builds.length && fs.existsSync(asset)) {
      assert.equal(fs.readFileSync(asset, "utf8"), builds.at(-1).asset);
      outputSeen = true;
    }
  });
  async function until(predicate, label) {
    const end = Date.now() + 10000;
    while (!predicate()) {
      if (failure) throw failure;
      assert.ok(Date.now() < end, "Timed out waiting for " + label);
      await delay(10);
    }
  }
  try {
    function readyToEdit() {
      const info = watching.watcher?.getInfo();
      return info?.contextTimeInfoEntries.has(theme) && info.fileTimeInfoEntries.get(ready)?.timestamp === oldTime * 1000;
    }
    if (native) {
      await until(readyToEdit, "the first watch and the parent context scan");
    } else {
      await until(() => watching.watcher?.getInfo().fileTimeInfoEntries.get(ready)?.timestamp === oldTime * 1000,
        "the parent context scan");
    }
    await delay(100);
    const childContextAtEdit = readyToEdit();
    if (native) assert.ok(childContextAtEdit, "child directory subscription must still be active before the edit");
    edited = true;
    fs.writeFileSync(theme, "compiled-v2");
    await until(() => outputSeen, "the automatic rebuild on editing only the theme");
    await delay(500);
    if (failure) throw failure;
    return { ...builds[0], childContextAtEdit, settledAsset: fs.readFileSync(asset, "utf8") };
  } finally {
    await new Promise((ok, bad) => watching.close(err => err ? bad(err) : ok()));
    await new Promise((ok, bad) => compiler.close(err => err ? bad(err) : ok()));
    fs.rmSync(project, { recursive: true, force: true });
  }
}

if (process.argv[2] === "--one") {
  console.log(JSON.stringify(await observe(fs.realpathSync(process.argv[3]), process.argv[4] !== "watchpack")));
} else {
  const [base = "base/rspack.linux-x64-gnu.node", head = "head/rspack.linux-x64-gnu.node", core = "package/dist/index.js"] = process.argv.slice(2);
  for (const side of ["base", "head", "watchpack", "head", "base"]) {
    const binding = fs.realpathSync(side === "base" ? base : head);
    const value = JSON.parse(execFileSync(process.execPath, [self, "--one", core, side === "watchpack" ? "watchpack" : "native"], {
      env: { ...process.env, RSPACK_BINDING: binding, NAPI_RS_NATIVE_LIBRARY_PATH: binding },
      encoding: "utf8", timeout: 30000,
    }));
    console.log(side, JSON.stringify(value));
    assert.equal(value.fileOnDisk, "compiled-v2");
    assert.equal(value.editReported, true);
    assert.equal(value.fileEntry, side === "head" ? "null" : "present");
    assert.equal(value.asset, side === "head" ? "fallback" : "compiled-v2");
    assert.equal(value.settledAsset, value.asset);
  }
}
