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
  const root = fs.mkdtempSync(
    path.join(os.tmpdir(), "rspack-first-directory-"),
  );
  const context = path.join(root, "templates");
  const scanMarker = path.join(context, "marker.txt");
  const optional = path.join(root, "optional");
  const directory = path.join(optional, "generated");
  const staged = path.join(root, "staged");
  const entry = path.join(root, "entry.js");
  const output = path.join(root, "dist", "choice.txt");
  for (const dir of [context, optional, staged]) fs.mkdirSync(dir);
  for (const [name, content] of [
    [scanMarker, ""],
    [entry, "module.exports = 1"],
    [path.join(staged, "value"), "generated"],
  ]) {
    fs.writeFileSync(name, content);
    fs.utimesSync(name, 1600000000, 1600000000);
  }
  for (const dir of [context, optional, staged])
    fs.utimesSync(dir, 1600000000, 1600000000);

  const compiler = rspack({
    mode: "development",
    devtool: false,
    context: root,
    entry: "./entry.js",
    output: { path: path.dirname(output), filename: "main.js" },
    experiments: { nativeWatcher: true },
    plugins: [
      {
        apply(compiler) {
          compiler.hooks.thisCompilation.tap(
            "OptionalDirectory",
            (compilation) => {
              compilation.contextDependencies.add(context);
              if (!fs.existsSync(directory))
                compilation.missingDependencies.add(directory);
              compilation.hooks.processAssets.tap(
                {
                  name: "OptionalDirectory",
                  stage:
                    compiler.webpack.Compilation
                      .PROCESS_ASSETS_STAGE_ADDITIONAL,
                },
                () => {
                  const content = fs.existsSync(directory)
                    ? fs.readFileSync(path.join(directory, "value"), "utf8")
                    : "fallback";
                  compilation.emitAsset(
                    "choice.txt",
                    new compiler.webpack.sources.RawSource(content),
                  );
                },
              );
            },
          );
        },
      },
    ],
  });

  const builds = [];
  const pause = new Int32Array(new SharedArrayBuffer(4));
  let moved = false,
    eventSeen = false,
    scannedBeforeDelivery = false,
    failure;
  const present = () =>
    compiler.watchFileSystem.getTimeInfoEntries().get(directory) != null;
  const emitted = () => fs.readFileSync(output, "utf8");
  const watching = compiler.watch(
    {
      aggregateTimeout: 25,
      ignored(filename) {
        // This marker is visited only by the initial context scan, after inotify is active.
        if (filename === scanMarker && !moved && builds.includes("fallback")) {
          fs.renameSync(staged, directory);
          moved = true;
        } else if (moved && !eventSeen && filename === directory) {
          eventSeen = true;
          // Select the ordering in which the scanner observes the path before
          // the filesystem event is classified. The predicate accepts every path.
          const end = Date.now() + 3000;
          while (!present() && Date.now() < end) Atomics.wait(pause, 0, 0, 2);
          scannedBeforeDelivery = present();
        }
        return false;
      },
    },
    (error, stats) => {
      if (error || stats.hasErrors())
        failure =
          error ?? new Error(stats.toString({ all: false, errors: true }));
      else builds.push(emitted());
    },
  );
  async function until(predicate, description) {
    const deadline = Date.now() + 12000;
    while (!predicate()) {
      if (failure) throw failure;
      if (Date.now() >= deadline)
        throw new Error("Timed out waiting for " + description);
      await delay(10);
    }
  }

  try {
    await until(() => eventSeen && present(), "the move and the snapshot");
    assert.ok(
      scannedBeforeDelivery,
      "the live event was not held until after the scan",
    );
    await delay(1500);
    if (failure) throw failure;
    const result = {
      automaticBuild: builds.includes("generated"),
      afterMove: emitted(),
    };
    const previousBuilds = builds.length;
    fs.writeFileSync(entry, "module.exports = 2");
    await until(
      () => builds.slice(previousBuilds).includes("generated"),
      "the independent entry edit",
    );
    return { ...result, afterEntryEdit: emitted() };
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
    afterMove: "generated",
    afterEntryEdit: "generated",
  });
  assert.deepEqual(result.head, {
    automaticBuild: false,
    afterMove: "fallback",
    afterEntryEdit: "generated",
  });
}
