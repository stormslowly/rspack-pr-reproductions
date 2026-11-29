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
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "rspack-moved-subtree-"));
  const context = path.join(root, "assets");
  const tree = path.join(context, "tree");
  const previousFile = path.join(tree, "feature");
  const missingLeaf = path.join(previousFile, "index.js");
  const staged = path.join(root, "staged");
  const stagedDir = path.join(staged, "feature");
  const oldTree = path.join(root, "previous");
  const entry = path.join(root, "entry.fixture");
  const loader = path.join(root, "read-leaf.cjs");
  const dist = path.join(root, "dist"),
    bundle = path.join(dist, "main.js");
  fs.mkdirSync(tree, { recursive: true });
  fs.mkdirSync(stagedDir, { recursive: true });
  for (const [file, content] of [
    [previousFile, "legacy file"],
    [path.join(stagedDir, "index.js"), "GENERATED_MARK_12345"],
    [entry, "1"],
  ]) {
    fs.writeFileSync(file, content);
    fs.utimesSync(file, 1600000000, 1600000000);
  }
  for (const dir of [tree, context, stagedDir, staged])
    fs.utimesSync(dir, 1600000000, 1600000000);
  fs.writeFileSync(
    loader,
    [
      'const fs = require("node:fs");',
      "module.exports = function (input) {",
      "  const leaf = this.getOptions().leaf;",
      "  const exists = fs.existsSync(leaf);",
      "  if (exists) this.addDependency(leaf);",
      "  else this.addMissingDependency(leaf);",
      '  const value = exists ? fs.readFileSync(leaf, "utf8") : "FALLBACK_MARK_12345";',
      '  return "module.exports = " + JSON.stringify(value + input);',
      "};",
    ].join("\n"),
  );

  const updates = [],
    builds = [];
  let failure;
  const compiler = rspack({
    mode: "development",
    devtool: false,
    context: root,
    entry: "./entry.fixture",
    output: { path: dist, filename: "main.js" },
    experiments: { nativeWatcher: true },
    module: {
      rules: [
        {
          test: /\.fixture$/,
          type: "javascript/auto",
          use: [{ loader, options: { leaf: missingLeaf } }],
        },
      ],
    },
    plugins: [
      {
        apply(compiler) {
          compiler.hooks.thisCompilation.tap(
            "IndependentDependencies",
            (compilation) => {
              compilation.contextDependencies.add(context);
              compilation.fileDependencies.add(previousFile);
            },
          );
          compiler.hooks.watchRun.tap("RecordChanges", () =>
            updates.push(new Set(compiler.modifiedFiles)),
          );
        },
      },
    ],
  });
  function emitted() {
    return fs.readFileSync(bundle, "utf8").includes("GENERATED_MARK_12345")
      ? "generated"
      : "fallback";
  }
  async function until(predicate, operation) {
    const end = Date.now() + 12000;
    while (!predicate()) {
      if (failure) throw failure;
      assert.ok(Date.now() < end, "Timed out waiting for " + operation);
      await delay(10);
    }
  }
  // Exclude the directories' birth times from startup invalidations.
  await delay(2100);
  const watching = compiler.watch({ aggregateTimeout: 30 }, (error, stats) => {
    if (error || stats.hasErrors())
      failure =
        error ?? new Error(stats.toString({ all: false, errors: true }));
    else
      builds.push({
        value: emitted(),
        tracksMissing: [...stats.compilation.missingDependencies].includes(
          missingLeaf,
        ),
        tracksFile: [...stats.compilation.fileDependencies].includes(
          previousFile,
        ),
      });
  });
  try {
    await until(
      () =>
        builds.length &&
        compiler.watchFileSystem.getTimeInfoEntries().has(missingLeaf),
      "the initial watch",
    );
    assert.deepEqual(builds.at(-1), {
      value: "fallback",
      tracksMissing: true,
      tracksFile: true,
    });
    await delay(150);
    let previousBuilds = builds.length;
    fs.renameSync(tree, oldTree);
    await until(
      () =>
        builds.length > previousBuilds &&
        !compiler.watchFileSystem.getTimeInfoEntries().get(previousFile),
      "removal of the old tree",
    );
    await delay(175);
    assert.deepEqual(builds.at(-1), {
      value: "fallback",
      tracksMissing: true,
      tracksFile: true,
    });

    previousBuilds = builds.length;
    const previousUpdates = updates.length;
    fs.renameSync(staged, tree);
    await until(
      () => builds.length > previousBuilds,
      "the build triggered by the move",
    );
    await delay(250);
    const events = updates.slice(previousUpdates);
    const result = {
      afterMove: emitted(),
      parentChanged: events.some((batch) => batch.has(context)),
      leafChanged: events.some((batch) => batch.has(missingLeaf)),
      leafOnDisk: fs.existsSync(missingLeaf),
    };
    previousBuilds = builds.length;
    fs.writeFileSync(entry, "2");
    await until(
      () =>
        builds
          .slice(previousBuilds)
          .some((build) => build.value === "generated"),
      "a separate edit to the loader input",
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
          timeout: 65000,
        },
      ),
    );
  const result = { base: run(base), head: run(head) };
  console.log(JSON.stringify(result));
  const expected = {
    afterMove: "generated",
    parentChanged: true,
    leafChanged: true,
    leafOnDisk: true,
    afterEntryEdit: "generated",
  };
  assert.deepEqual(result.base, expected);
  assert.deepEqual(result.head, {
    ...expected,
    afterMove: "fallback",
    leafChanged: false,
  });
}
