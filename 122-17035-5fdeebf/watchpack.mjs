import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { setTimeout as delay } from 'node:timers/promises';
const load = createRequire(import.meta.url);
const pkg = load.resolve((process.env.WATCHPACK_ROOT || 'watchpack') + '/package.json');
assert.equal(load(pkg).version, '2.6.4');
const wpRequire = createRequire(pkg);
const graceful = wpRequire('graceful-fs');
const Watchpack = load(path.dirname(pkg));

async function until(pred, label) {
  const end = Date.now() + 6000;
  while (!pred()) {
    if (Date.now() >= end) throw new Error('timeout: ' + label);
    await delay(1);
  }
}

async function trial(kind) {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'wp-scan-epoch-'));
  const outer = path.join(temp, 'src'), middle = path.join(outer, 'packages'), child = path.join(middle, 'generated');
  const next = path.join(temp, 'prepared'), entry = path.join(child, 'entry.js');
  fs.mkdirSync(outer);
  fs.mkdirSync(next);
  fs.writeFileSync(path.join(next, 'entry.js'), 'module.exports = 1');
  fs.mkdirSync(middle);
  if (kind !== 'missing') fs.mkdirSync(child);
  if (kind === 'stable') fs.renameSync(next, child);

  const original = graceful.readdir;
  let release, resumeMiddle, holdMiddle = true, held = false, childReads = 0;
  // Hold the outer listing and defer enumeration of the intermediate directory until
  // the explicit child's first attempt finishes. All directory reads use the real fs.
  graceful.readdir = function(dir, ...args) {
    if (dir === child) childReads++;
    if (dir === middle && holdMiddle) {
      resumeMiddle = () => original.call(this, dir, ...args);
      return;
    }
    if (dir !== outer || held) return original.call(this, dir, ...args);
    held = true;
    const callback = args.pop();
    return original.call(this, dir, ...args, (err, entries) => {
      release = () => callback(err, entries);
    });
  };
  // Keep periodic recovery outside the measurement: this tests startup scanning.
  const wp = new Watchpack({ followSymlinks: false, poll: 60000, aggregateTimeout: 10 });
  try {
    wp.watch({ directories: [outer, child], startTime: Date.now() - 3000 });
    const dw = key => wp.watcherManager.directoryWatchers.get(key);
    await until(() => release && dw(child) && !dw(child).initialScan && !dw(child).scanning, 'child first pass');
    if (kind !== 'stable') {

      fs.renameSync(next, child);
    }
    holdMiddle = false;
    release();
    resumeMiddle?.();
    await until(() => !dw(outer).initialScan && !dw(outer).scanning && (!dw(middle) || (!dw(middle).initialScan && !dw(middle).scanning)) && !dw(child).scanning, 'end of scan');
    const files = new Map(), dirs = new Map();
    wp.collectTimeInfoEntries(files, dirs);
    assert.ok(dirs.has(child));
    assert.equal(fs.readFileSync(entry, 'utf8'), 'module.exports = 1');
    return { entry: typeof files.get(entry)?.timestamp === 'number', childReads };
  } finally {
    wp.close();
    graceful.readdir = original;
    fs.rmSync(temp, { recursive: true, force: true });
  }
}
for (const kind of ['stable', 'missing']) {
  const result = await trial(kind);
  console.log('watchpack@2.6.4', kind, result);
  assert.equal(result.entry, true);
}
