import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

function watched(directory) {
  const ino = fs.statSync(directory, { bigint: true }).ino.toString(16);
  for (const fd of fs.readdirSync('/proc/self/fdinfo')) {
    try {
      const info = fs.readFileSync('/proc/self/fdinfo/' + fd, 'utf8');
      if (info.split('\n').some(line => line.startsWith('inotify ') && line.includes(' ino:' + ino + ' '))) return true;
    } catch (e) {
      if (e.code !== 'ENOENT') throw e;
    }
  }
  return false;
}

async function until(check, label, ms = 8000) {
  const deadline = Date.now() + ms;
  while (!check()) {
    if (Date.now() > deadline) throw new Error('Timed out waiting for ' + label);
    await delay(20);
  }
}

async function compileAndEdit() {
  const require = createRequire(path.join(process.cwd(), 'package.json'));
  const { rspack } = require('@rspack/core');
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'rspack-17007-compiler-')));
  const app = path.join(root, 'app');
  const src = path.join(root, 'external', 'src');
  const sub = path.join(src, 'sub');
  const direct = path.join(src, 'keep.txt');
  const target = path.join(sub, 'entry.txt');
  const unresolved = path.join(src, 'unresolved', 'module.js');
  const secondDir = path.join(root, 'control-2');
  const marker = path.join(secondDir, 'ready.txt');
  const entry = path.join(app, 'entry.txt');
  const loader = path.join(app, 'loader.cjs');
  const output = path.join(app, 'out');

  for (const dir of [app, sub, secondDir]) fs.mkdirSync(dir, { recursive: true });
  for (const [file, value] of [[entry, 'first'], [direct, 'keep'], [target, 'OLD'], [marker, 'ready']]) {
    fs.writeFileSync(file, value);
    const old = new Date(Date.now() - 60000);
    fs.utimesSync(file, old, old);
  }
  fs.writeFileSync(loader, [
    "const fs = require('node:fs');",
    'module.exports = function (source) {',
    '  const {direct, target, missing, marker} = this.getOptions();',
    '  this.addDependency(direct);',
    '  this.addDependency(target);',
    "  if (source.trim() === 'first') this.addMissingDependency(missing);",
    '  else this.addDependency(marker);',
    "  return 'module.exports = ' + JSON.stringify(fs.readFileSync(target, 'utf8')) + ';';",
    '};'
  ].join('\n'));

  const compiler = rspack({
    context: app, entry, mode: 'development', devtool: false, target: 'node',
    experiments: { nativeWatcher: true },
    output: { path: output, filename: 'bundle.cjs', library: { type: 'commonjs2' } },
    module: { rules: [{ test: /\.txt$/, use: [{ loader, options: { direct, target, missing: unresolved, marker } }] }] }
  });
  const builds = [];
  const errors = [];
  const outputFile = path.join(output, 'bundle.cjs');
  const watching = compiler.watch({ aggregateTimeout: 20 }, (err, stats) => {
    if (err || stats.hasErrors()) { errors.push(String(err || stats.toString('errors-only'))); return; }
    delete require.cache[outputFile];
    builds.push(require(outputFile));
  });
  try {
    await until(() => builds.length || errors.length, 'initial bundle');
    assert.deepEqual(errors, []);
    await until(() => watched(sub), 'initial source subscription');
    fs.writeFileSync(entry, 'second');
    await until(() => builds.length >= 2 && watched(secondDir), 'registration after dropping the missing dependency');
    await delay(250);
    const childWatched = watched(sub);
    const before = builds.length;
    fs.writeFileSync(target, 'NEW');
    const deadline = Date.now() + 1800;
    while (!builds.slice(before).includes('NEW') && Date.now() < deadline) await delay(20);
    const targetRebuilt = builds.slice(before).includes('NEW');
    const afterTargetEdit = builds.at(-1);
    const beforeControl = builds.length;
    fs.writeFileSync(entry, 'control');
    await until(() => builds.length > beforeControl, 'independent entry edit');
    assert.deepEqual(errors, []);
    return { childWatched, targetRebuilt, afterTargetEdit, controlRebuilt: true, afterControlEdit: builds.at(-1) };
  } finally {
    await new Promise((resolve, reject) => watching.close(error => error ? reject(error) : resolve()));
    await new Promise((resolve, reject) => compiler.close(error => error ? reject(error) : resolve()));
    fs.rmSync(root, { recursive: true, force: true });
  }
}

assert.equal(process.platform, 'linux');
if (process.argv[2] === '--worker') {
  console.log(JSON.stringify(await compileAndEdit()));
} else {
  assert.ok(process.argv[2] && process.argv[3], 'Usage: node compiler-watch.mjs BASE.node HEAD.node');
  function run(binary) {
    return JSON.parse(execFileSync(process.execPath, [fileURLToPath(import.meta.url), '--worker'], {
      env: { ...process.env, NAPI_RS_NATIVE_LIBRARY_PATH: path.resolve(binary) },
      encoding: 'utf8',
      timeout: 30000,
    }));
  }
  const base = run(process.argv[2]);
  const head = run(process.argv[3]);
  console.log(JSON.stringify({ base, head }));
  assert.deepEqual(base, { childWatched: true, targetRebuilt: true, afterTargetEdit: 'NEW', controlRebuilt: true, afterControlEdit: 'NEW' });
  assert.deepEqual(head, { childWatched: false, targetRebuilt: false, afterTargetEdit: 'OLD', controlRebuilt: true, afterControlEdit: 'NEW' });
}
