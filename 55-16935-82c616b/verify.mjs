import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath, pathToFileURL } from "node:url";

async function observe() {
  const { rspack } = await import(
    pathToFileURL(fs.realpathSync(process.env.RSPACK_CORE)).href
  );
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "rspack-template-watch-"));
  const templates = path.join(root, "templates");
  const item = path.join(templates, "item");
  const entry = path.join(root, "entry.js");
  const staging = path.join(root, "staging");
  const dist = path.join(root, "dist");
  const asset = path.join(dist, "view.txt");
  fs.mkdirSync(templates);
  for (const [filename, content] of [
    [entry, "module.exports=1"],
    [item, "v1"],
    [staging, "v2"],
  ]) {
    fs.writeFileSync(filename, content);
    fs.utimesSync(filename, 1600000000, 1600000000);
  }

  const builds = [];
  let failure;
  let observeFinalEdit = false;
  let sawInput = false;
  const compiler = rspack({
    mode: "development",
    devtool: false,
    context: root,
    entry: "./entry.js",
    output: { path: dist, filename: "main.js" },
    experiments: { nativeWatcher: true },
    plugins: [
      {
        apply(compiler) {
          compiler.hooks.thisCompilation.tap(
            "TemplateDirectory",
            (compilation) => {
              compilation.contextDependencies.add(templates);
              compilation.hooks.processAssets.tap(
                {
                  name: "TemplateDirectory",
                  stage:
                    compiler.webpack.Compilation
                      .PROCESS_ASSETS_STAGE_ADDITIONAL,
                },
                () => {
                  const text = fs.statSync(item).isDirectory()
                    ? "directory"
                    : fs.readFileSync(item, "utf8");
                  compilation.emitAsset(
                    "view.txt",
                    new compiler.webpack.sources.RawSource(text),
                  );
                },
              );
            },
          );
        },
      },
    ],
  });

  const emitted = () => fs.readFileSync(asset, "utf8");
  async function until(predicate, description) {
    const deadline = Date.now() + 10000;
    while (!predicate()) {
      if (failure) throw failure;
      assert.ok(Date.now() < deadline, "Timed out waiting for " + description);
      await delay(10);
    }
  }
  const watching = compiler.watch(
    {
      aggregateTimeout: 25,
      ignored(filename) {
        if (observeFinalEdit && filename === item) sawInput = true;
        return false;
      },
    },
    (error, stats) => {
      if (error || stats.hasErrors()) {
        failure =
          error ?? new Error(stats.toString({ all: false, errors: true }));
      } else if (
        ![...stats.compilation.contextDependencies].includes(templates) ||
        [...stats.compilation.fileDependencies].includes(item)
      ) {
        failure = new Error(
          "Expected a context dependency with no individual file subscription",
        );
      } else {
        builds.push(emitted());
      }
    },
  );

  try {
    await until(
      () =>
        builds.includes("v1") &&
        compiler.watchFileSystem.getTimeInfoEntries().get(item)?.timestamp,
      "initial watch",
    );
    await delay(200);
    fs.unlinkSync(item);
    fs.mkdirSync(item);
    await until(() => builds.includes("directory"), "directory build");
    await delay(200);
    fs.rmdirSync(item);
    fs.renameSync(staging, item);
    await delay(200);
    // Both versions start the decisive edit from the same output and a live watch.
    fs.writeFileSync(entry, "module.exports=2");
    await until(() => builds.includes("v2"), "restored file build");
    await delay(350);

    const beforeEdit = builds.length;
    observeFinalEdit = true;
    fs.writeFileSync(item, "v3");
    await until(() => sawInput, "the native event for the final template edit");
    await delay(1500);
    if (failure) throw failure;
    const result = {
      automaticBuild: builds.slice(beforeEdit).includes("v3"),
      assetAfterTemplateEdit: emitted(),
    };
    const beforeControl = builds.length;
    fs.writeFileSync(entry, "module.exports=3");
    await until(
      () => builds.slice(beforeControl).includes("v3"),
      "the independent entry edit",
    );
    return { ...result, assetAfterEntryEdit: emitted() };
  } finally {
    await new Promise((resolve, reject) =>
      watching.close((error) => (error ? reject(error) : resolve())),
    );
    await new Promise((resolve, reject) =>
      compiler.close((error) => (error ? reject(error) : resolve())),
    );
    fs.rmSync(root, { recursive: true, force: true });
  }
}

if (process.argv[2] === "--one") {
  console.log(JSON.stringify(await observe()));
} else {
  const [base, head] = process.argv.slice(2);
  assert.ok(
    base && head && process.env.RSPACK_CORE,
    "Set RSPACK_CORE and run node verify.mjs BASE.node HEAD.node",
  );
  const run = (binding) =>
    JSON.parse(
      execFileSync(
        process.execPath,
        [fileURLToPath(import.meta.url), "--one"],
        {
          env: {
            ...process.env,
            NAPI_RS_NATIVE_LIBRARY_PATH: fs.realpathSync(binding),
          },
          encoding: "utf8",
          timeout: 60000,
        },
      ),
    );
  const result = { base: run(base), head: run(head) };
  console.log(JSON.stringify(result));
  assert.deepEqual(result.base, {
    automaticBuild: true,
    assetAfterTemplateEdit: "v3",
    assetAfterEntryEdit: "v3",
  });
  assert.deepEqual(result.head, {
    automaticBuild: false,
    assetAfterTemplateEdit: "v2",
    assetAfterEntryEdit: "v3",
  });
}
