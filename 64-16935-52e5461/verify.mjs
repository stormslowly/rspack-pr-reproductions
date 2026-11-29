import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath, pathToFileURL } from "node:url";

function readTemplates(directory) {
  try {
    return fs.readdirSync(directory).sort();
  } catch (error) {
    if (error.code === "ENOENT") return [];
    throw error;
  }
}

async function observe(backend, spelling) {
  const core = fs.realpathSync(process.env.RSPACK_CORE);
  const { rspack } = await import(pathToFileURL(core).href);
  const requireFromCore = createRequire(core);
  const bundledWatchpack = requireFromCore("../compiled/watchpack/index.js");
  const version = requireFromCore("../compiled/watchpack/package.json").version
    ?? requireFromCore("watchpack/package.json").version;

  const project = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), "manifest-project-"));
  const templates = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), "manifest-templates-"));
  const src = path.join(templates, "src");
  const pkg = path.join(src, "packages", "docs");
  const physical = path.join(pkg, "views");
  const separator = { plain: "/", double: "//", dot: "/./" }[spelling];
  assert.ok(separator);
  const views = src + separator + "packages/docs/views";
  const theme = path.join(physical, "theme.txt");
  const marker = path.join(templates, "ready");
  const entry = path.join(project, "entry.js");
  const output = path.join(project, "dist");
  fs.mkdirSync(physical, { recursive: true });
  fs.writeFileSync(theme, "theme");
  fs.utimesSync(theme, 1600000000, 1600000000);
  fs.writeFileSync(marker, "ready");
  fs.writeFileSync(path.join(project, "templates.fixture"), "");
  const edit = (iteration) =>
    fs.writeFileSync(entry, 'require("./templates.fixture"); module.exports = ' + iteration);
  edit(1);

  let cachedListing;
  let scannedAt = 0;
  let lastSnapshot;
  const builds = [];
  let failure;
  const compiler = rspack({
    mode: "development", context: project, entry: "./entry.js", devtool: false,
    output: { path: output, filename: "bundle.js" },
    experiments: { nativeWatcher: backend === "native" },
    module: { rules: [{
      test: /\.fixture$/, type: "javascript/auto",
      use: [{
        loader: fileURLToPath(new URL("./context-loader.cjs", import.meta.url)),
        options: { directories: [src, pkg, views], marker },
      }],
    }] },
    plugins: [{
      apply(compiler) {
        compiler.hooks.thisCompilation.tap("TemplateManifest", (compilation) => {
          compilation.hooks.processAssets.tap({
            name: "TemplateManifest",
            stage: compiler.webpack.Compilation.PROCESS_ASSETS_STAGE_ADDITIONAL,
          }, () => {
            const row = compiler.contextTimestamps?.get(views);
            const packageReported = [pkg, views].some((name) =>
              compiler.modifiedFiles?.has(name) || compiler.removedFiles?.has(name),
            );
            if (!cachedListing || packageReported || row === null || row?.safeTime >= scannedAt) {
              scannedAt = Date.now();
              cachedListing = readTemplates(views);
            }
            lastSnapshot = {
              record: row === null ? "null" : row === undefined ? "no-key" : "entry",
              packageReported,
              parentReported: compiler.modifiedFiles?.has(src) ?? false,
            };
            compilation.emitAsset("templates.json",
              new compiler.webpack.sources.RawSource(JSON.stringify(cachedListing)));
          });
        });
      },
    }],
  });

  async function until(check, label) {
    const deadline = Date.now() + 10000;
    while (!check()) {
      if (failure) throw failure;
      assert.ok(Date.now() < deadline, label + " " + JSON.stringify(builds));
      await delay(10);
    }
  }
  await delay(2100);
  const watching = compiler.watch({ aggregateTimeout: 25, followSymlinks: false }, (error, stats) => {
    if (error || stats.hasErrors()) {
      failure = error ?? new Error(stats.toString({ all: false, errors: true }));
    } else {
      const manifest = JSON.parse(fs.readFileSync(path.join(output, "templates.json"), "utf8"));
      builds.push({ ...lastSnapshot, onDisk: fs.existsSync(views), manifest });
    }
  });
  try {
    await until(() => builds.length && watching.watcher?.getInfo().fileTimeInfoEntries.get(theme)?.timestamp, "initial watch");
    assert.equal(compiler.watchFileSystem.watcher instanceof bundledWatchpack, backend === "watchpack");
    assert.equal(version, "2.6.4");
    assert.deepEqual(builds.at(-1).manifest, ["theme.txt"]);
    await delay(150);
    const first = builds.length;
    edit(2);
    await until(() => builds.slice(first).some((b) => b.record === "entry"), "warm build");
    await delay(150);

    const original = builds.length;
    fs.renameSync(pkg, path.join(templates, "archived"));
    await until(() => builds.slice(original).some((b) => !b.onDisk && b.parentReported), "move-triggered build");
    const afterMove = builds.slice(original).find((b) => !b.onDisk && b.parentReported);
    await delay(180);
    const moved = builds.length;
    edit(3);
    await until(() => builds.length > moved, "independent source edit");
    return { afterMove, afterEdit: builds.at(-1) };
  } finally {
    await new Promise((resolve, reject) => watching.close((error) => error ? reject(error) : resolve()));
    await new Promise((resolve, reject) => compiler.close((error) => error ? reject(error) : resolve()));
    fs.rmSync(project, { recursive: true, force: true });
    fs.rmSync(templates, { recursive: true, force: true });
  }
}

if (process.argv[2] === "--one") {
  console.log(JSON.stringify(await observe(process.argv[3], process.argv[4])));
} else {
  const [base, head] = process.argv.slice(2);
  assert.ok(base && head && process.env.RSPACK_CORE, "RSPACK_CORE=/path/to/dist/index.js node verify.mjs BASE.node HEAD.node");
  function run(binding, backend, spelling) {
    return JSON.parse(execFileSync(process.execPath, [
      fileURLToPath(import.meta.url), "--one", backend, spelling,
    ], {
      env: { ...process.env, NAPI_RS_NATIVE_LIBRARY_PATH: fs.realpathSync(binding) },
      encoding: "utf8", timeout: 45000,
    }));
  }
  const result = {
    base: run(base, "native", "double"),
    head: run(head, "native", "double"),
    headPlain: run(head, "native", "plain"),
    watchpack: run(head, "watchpack", "double"),
  };
  console.log(JSON.stringify(result));
  for (const name of ["base", "head", "headPlain", "watchpack"]) {
    for (const state of [result[name].afterMove, result[name].afterEdit]) {
      assert.equal(state.onDisk, false);
      assert.deepEqual(state.manifest, name === "head" ? ["theme.txt"] : []);
    }
  }
  assert.equal(result.base.afterMove.record, "null");
  assert.equal(result.headPlain.afterMove.record, "null");
  assert.equal(result.head.afterMove.record, "entry");
  assert.equal(result.head.afterMove.packageReported, false);
  assert.equal(result.watchpack.afterMove.packageReported, true);
}
