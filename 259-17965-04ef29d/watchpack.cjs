const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const assert = require('node:assert/strict');
const {once} = require('node:events');
const {setTimeout: sleep} = require('node:timers/promises');
const Watchpack = require(process.argv[2] || 'watchpack');

async function run(promote) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'wp-17965-'));
  const marker = path.join(root, 'marker.js');
  const file = path.join(root, 'theme.js');
  fs.writeFileSync(marker, 'before');
  const past = new Date(Date.now() - 60000);
  fs.utimesSync(marker, past, past);
  const events = [];
  const watcher = new Watchpack({aggregateTimeout: 40, poll: 500, followSymlinks: false});
  watcher.on('remove', p => events.push('remove ' + path.basename(p)));
  watcher.on('change', p => events.push('change ' + path.basename(p)));
  watcher.on('aggregated', (changed, removed) => {
    for (const p of removed) events.push('deleted ' + path.basename(p));
    for (const p of changed) events.push('changed ' + path.basename(p));
  });
  try {
    watcher.watch({files: [marker], missing: [file], startTime: Date.now()});
    await once(watcher, 'ready');
    await sleep(60);
    watcher.pause();
    const startTime = Date.now();
    await sleep(570);
    fs.writeFileSync(file, 'generated');
    assert.equal(fs.readFileSync(file, 'utf8'), 'generated');
    await sleep(65);
    watcher.watch({files: promote ? [marker,file] : [marker], missing: promote ? [] : [file], startTime});
    await sleep(140);
    assert(fs.statSync(file).isFile());
    await sleep(680);
    console.log(promote ? 'promote' : 'keep', events);
    assert.deepEqual(events, ['change theme.js', 'changed theme.js']);
    fs.writeFileSync(file, 'edited');
    await sleep(720);
    fs.unlinkSync(file);
    await sleep(720);
    assert.deepEqual(events.slice(2), ['change theme.js', 'changed theme.js', 'remove theme.js', 'deleted theme.js']);
  } finally {
    watcher.close();
    fs.rmSync(root, {recursive: true, force: true});
  }
}
Promise.all([run(false), run(true)]).catch(e=>{console.error(e);process.exitCode=1});
