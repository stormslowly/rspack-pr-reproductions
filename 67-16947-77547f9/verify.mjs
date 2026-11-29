import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath, pathToFileURL } from "node:url";

async function observe(corePath) {
  const { rspack, sources } = await import(pathToFileURL(corePath).href);
  const root = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), "batch-registration-"));
  const configDir = path.join(root, "config");
  const initial = path.join(configDir, "initial.txt");
  const entry = path.join(root, "index.js");
  const staging = path.join(root, "replacement.tmp");
  const dist = path.join(root, "dist");
  const asset = path.join(dist, "observed.json");
  fs.mkdirSync(configDir);
  const configs = Array.from({ length: 1800 }, (_, i) => path.join(configDir, "item" + i + ".txt"));
  const previousMtime = 1600000000;
  const replacementMtime = 1700000000;
  for (const file of [initial, ...configs]) {
    fs.writeFileSync(file, "original");
    fs.utimesSync(file, previousMtime, previousMtime);
  }
  fs.writeFileSync(entry, "module.exports=1");
  fs.utimesSync(entry, previousMtime, previousMtime);
  fs.writeFileSync(staging, "edited configuration");
  fs.utimesSync(staging, replacementMtime, replacementMtime);

  const candidates = new Set(configs);
  const checked = new Set();
  let first;
  let invalidated = false;
  let result;
  let failure;
  const compiler = rspack({
    mode: "development", devtool: false, context: root, entry: "./index.js",
    output: { path: dist, filename: "bundle.js" },
    experiments: { nativeWatcher: true },
    plugins: [{
      apply(compiler) {
        compiler.hooks.watchRun.tap("ReadChangedConfig", () => {
          if (!invalidated || result) return;
          result = {
            changed: compiler.modifiedFiles.has(first),
            listed: compiler.fileTimestamps.has(first),
            timestamp: compiler.fileTimestamps.get(first)?.timestamp ?? null,
          };
        });
        compiler.hooks.thisCompilation.tap("ConfigFiles", compilation => {
          compilation.hooks.processAssets.tap("ConfigFiles", () => {
            compilation.fileDependencies.add(initial);
            if (fs.readFileSync(entry, "utf8") === "module.exports=2") {
              compilation.fileDependencies.addAll(configs);
            }
            if (result) compilation.emitAsset("observed.json", new sources.RawSource(JSON.stringify(result)));
          });
        });
      },
    }],
  });
  const watching = compiler.watch({
    aggregateTimeout: 15,
    ignored(file) {
      if (candidates.has(file)) {
        first ??= file;
        checked.add(file);
      }
      return false;
    },
  }, (err, stats) => {
    if (err || stats.hasErrors()) failure = err ?? new Error(stats.toString({ errors: true }));
  });
  async function until(predicate, description) {
    const deadline = Date.now() + 15000;
    while (!predicate()) {
      if (failure) throw failure;
      assert.ok(Date.now() < deadline, "Timed out waiting for " + description);
      await delay(2);
    }
  }
  try {
    await until(() => watching.watcher?.getInfo().fileTimeInfoEntries.get(initial)?.timestamp,
      "the initial watch on the config directory's existing dependency");
    await delay(100);
    fs.writeFileSync(entry, "module.exports=2");
    await until(() => checked.size >= 16, "the start of the new file registrations");
    fs.renameSync(staging, first);
    await until(() => watching.watcher?.getInfo().changes.has(first), "the native watcher to report the real edit");
    const contexts = watching.watcher.getInfo().contextTimeInfoEntries;
    assert.ok(![...contexts.keys()].some(dir => first === dir || first.startsWith(dir + path.sep)));
    const acceptedWhenInvalidated = checked.size;
    assert.ok(acceptedWhenInvalidated < configs.length, "The registration batch finished before the invalidation");
    invalidated = true;
    watching.invalidate();
    await until(() => fs.existsSync(asset), "the explicitly invalidated build");
    assert.equal(fs.statSync(first).mtimeMs, replacementMtime * 1000);
    const observed = JSON.parse(fs.readFileSync(asset, "utf8"));
    assert.equal(observed.changed, true);
    return { ...observed, acceptedWhenInvalidated };
  } finally {
    await new Promise((ok, bad) => watching.close(err => err ? bad(err) : ok()));
    await new Promise((ok, bad) => compiler.close(err => err ? bad(err) : ok()));
    fs.rmSync(root, { recursive: true, force: true });
  }
}

if (process.argv[2] === "--one") {
  console.log(JSON.stringify(await observe(fs.realpathSync(process.argv[3]))));
} else {
  const [base = "base/rspack.linux-x64-gnu.node", head = "head/rspack.linux-x64-gnu.node",
    core = "package/dist/index.js"] = process.argv.slice(2);
  for (const side of ["base", "head", "head", "base"]) {
    const binding = fs.realpathSync(side === "base" ? base : head);
    const result = JSON.parse(execFileSync(process.execPath, [
      fileURLToPath(import.meta.url), "--one", core,
    ], {
      env: { ...process.env, RSPACK_BINDING: binding, NAPI_RS_NATIVE_LIBRARY_PATH: binding },
      encoding: "utf8", timeout: 45000,
    }));
    console.log(side, JSON.stringify(result));
    assert.equal(result.listed, side === "base");
    assert.equal(result.timestamp, side === "base" ? 1700000000000 : null);
  }
}
