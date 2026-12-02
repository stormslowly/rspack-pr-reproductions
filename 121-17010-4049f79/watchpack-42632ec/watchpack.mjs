import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';

const script = fileURLToPath(import.meta.url);
const require = createRequire(import.meta.url);
const wpPackage = process.env.WATCHPACK_ROOT || 'watchpack';
const version = require(path.join(wpPackage, 'package.json')).version;
assert.equal(version, '2.6.4');
const Watchpack = require(wpPackage);

function snapshot(wp) {
  const files = new Map();
  const dirs = new Map();
  wp.collectTimeInfoEntries(files, dirs);
  return { files, dirs };
}

async function until(test, label) {
  const end = Date.now() + 10000;
  while (!test()) {
    if (Date.now() > end) throw new Error('Timed out: ' + label);
    await delay(8);
  }
}

async function removalHelper(leaf) {
  const parent = path.dirname(leaf);
  let disk;
  const timeout = setTimeout(() => {
    console.error('Missing native deletion notification');
    process.exit(1);
  }, 7000);
  try {
    await new Promise((resolve, reject) => {
      disk = fs.watch(parent, (kind, name) => {
        if (kind === 'rename' && name === path.basename(leaf) && !fs.existsSync(leaf)) resolve();
      });
      disk.on('error', reject);
      fs.rmdirSync(leaf);
    });
  } finally {
    clearTimeout(timeout);
    disk?.close();
  }
}

async function trial(order) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'wp-directory-withdraw-'));
  const outer = path.join(tmp, 'templates');
  const middle = path.join(outer, 'package');
  const leaf = path.join(middle, 'locales');
  const workspace = path.join(tmp, 'workspace-package');
  const checkpoint = path.join(outer, 'checkpoint.js');
  fs.mkdirSync(outer);
  fs.mkdirSync(path.join(workspace, 'locales'), { recursive: true });
  fs.symlinkSync(workspace, middle, 'dir');

  let insideWatch = false;
  let deleted = false;
  let insideCallback = false;
  const calls = [];
  function remove() {
    assert.equal(deleted, false);
    execFileSync(process.execPath, [script, '--delete', leaf], { timeout: 10000, stdio: 'pipe' });
    assert.equal(fs.existsSync(leaf), false);
    deleted = true;
  }
  const wp = new Watchpack({ followSymlinks: false, aggregateTimeout: 10, ignored(candidate) {
    if (insideWatch) {
      calls.push(candidate);
      const matches = candidate === middle || (order === 'inside' && candidate === outer);
      if (order !== 'early' && matches && !deleted) {
        remove();
        insideCallback = true;
      }
    }
    return false;
  }});
  const set = directories => wp.watch({ files: [], directories, missing: [], startTime: Date.now() });
  const present = () => {
    const row = snapshot(wp).dirs.get(leaf);
    return row !== null && row !== undefined;
  };
  let checkpointDelivered = false;
  wp.on('change', p => { if (p === checkpoint) checkpointDelivered = true; });
  try {
    set([outer, leaf]);
    await until(() => {
      const rows = snapshot(wp);
      return rows.files.get(middle)?.timestamp > 0 && rows.dirs.get(leaf)?.safeTime !== undefined
        && [...wp.directoryWatchers.values()].every(w => !w.watcher.directoryWatcher.initialScan);
    }, 'initial outer and leaf scans');
    assert.ok(present());
    fs.unlinkSync(middle);
    fs.renameSync(workspace, middle);
    if (order === 'early') remove();
    insideWatch = true;
    try { set([outer]); } finally { insideWatch = false; }
    if (!deleted) remove();
    const after = present();
    set([outer]);
    const idle = present();

    fs.writeFileSync(checkpoint, 'checkpoint');
    await until(() => checkpointDelivered, 'native notification on retained outer context');
    const settled = present();
    assert.equal(fs.existsSync(leaf), false);
    assert.ok(snapshot(wp).dirs.has(outer));
    if (order === 'inside') assert.ok(insideCallback, 'must delete during the real synchronous watch call');
    console.log(JSON.stringify({ version, order, insideCallback, checkedMiddle: calls.includes(middle), after, idle, settled }));
    assert.deepEqual([after, idle, settled], [false, false, false]);
  } finally {
    wp.close();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

if (process.argv[2] === '--delete') {
  await removalHelper(process.argv[3]);
} else {
  for (const order of ['early', 'middle', 'inside']) await trial(order);
}
