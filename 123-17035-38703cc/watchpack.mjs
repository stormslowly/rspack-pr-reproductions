import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { setTimeout as delay } from 'node:timers/promises';
const load = createRequire(import.meta.url);
const pkg = load.resolve((process.env.WATCHPACK_ROOT || 'watchpack') + '/package.json');
assert.equal(load(pkg).version, '2.6.4');
const Watchpack = load(path.dirname(pkg));
const io = createRequire(pkg)('graceful-fs');

async function until(test) {
  const end = Date.now() + 7000;
  while (!test()) { if (Date.now() > end) throw Error('watcher did not reach checkpoint'); await delay(3); }
}

async function trial(retiredFirst) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'watchpack-scan-registration-'));
  const marker = path.join(root, 'scan-marker'), leaf = path.join(root, 'live-child');
  fs.writeFileSync(marker, 'ready');
  const held = [];
  const original = io.lstat;
  io.lstat = function(candidate, ...args) {
    if (candidate !== marker || held.length >= 2) return original.call(this, candidate, ...args);
    const cb = args.pop();
    return original.call(this, candidate, ...args, (...result) => {
      if (held.length < 2) held.push(() => cb(...result));
      else cb(...result);
    });
  };
  const w = new Watchpack({ followSymlinks: false, aggregateTimeout: 10 });
  const watch = directories => w.watch({ directories, startTime: Date.now() });
  const visible = () => {
    const dirs = new Map();
    w.collectTimeInfoEntries(new Map(), dirs);
    return dirs.get(leaf)?.safeTime !== undefined;
  };
  try {
    watch([root]);
    await until(() => held.length === 1);
    const first = w.watcherManager.directoryWatchers.get(root);
    watch([]);
    watch([root]);
    await until(() => held.length === 2);
    const second = w.watcherManager.directoryWatchers.get(root);
    assert.notEqual(first, second);
    fs.mkdirSync(leaf);
    await until(visible);
    const order = retiredFirst ? [0, 1] : [1, 0];
    held[order[0]]();
    await new Promise(resolve => setImmediate(resolve));
    held[order[1]]();
    await until(() => !second.scanning);
    assert.ok(fs.statSync(leaf).isDirectory());
    return visible();
  } finally {
    w.close();
    io.lstat = original;
    fs.rmSync(root, { recursive: true, force: true });
  }
}
const result = { retiredFirst: await trial(true), replacementFirst: await trial(false) };
console.log('watchpack@2.6.4', result);
assert.deepEqual(result, { retiredFirst: true, replacementFirst: true });
