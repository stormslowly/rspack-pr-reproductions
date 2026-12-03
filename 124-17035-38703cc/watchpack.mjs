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
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'wp-repeat-missing-'));
const optional = path.join(root, 'optional.js');
const marker = path.join(root, 'marker.js');
fs.writeFileSync(optional, 'optional');
fs.utimesSync(optional, 1600000000, 1600000000);
const wp = new Watchpack({ poll: 50, aggregateTimeout: 10 });
const events = [];
wp.on('change', p => events.push(p));
async function until(test) {
  const end = Date.now() + 8000;
  while (!test()) { if (Date.now() > end) throw Error('poll did not finish'); await delay(3); }
}
try {
  wp.watch({ files: [], directories: [root], missing: [optional], startTime: Date.now() });
  const dw = wp.watcherManager.directoryWatchers.get(root);
  const nextPass = async () => {
    const before = dw.initialScanFinished;
    await until(() => dw.initialScanFinished > before && !dw.scanning);
  };
  await until(() => !dw.initialScan && !dw.scanning);
  const files = new Map();
  wp.collectTimeInfoEntries(files, new Map());
  assert.equal(files.get(optional)?.timestamp, 1600000000000);
  assert.equal(events.filter(p => p === optional).length, 0);
  await nextPass();
  const first = events.filter(p => p === optional).length;
  fs.writeFileSync(marker, 'change');
  await until(() => events.includes(marker));
  await nextPass();
  const result = { firstRescan: first, secondRescan: events.filter(p => p === optional).length, markerChanged: events.includes(marker) };
  console.log('watchpack@2.6.4', result);
  assert.deepEqual(result, { firstRescan: 0, secondRescan: 0, markerChanged: true });
} finally {
  wp.close();
  fs.rmSync(root, { recursive: true, force: true });
}
