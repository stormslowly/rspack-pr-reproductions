const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const assert = require('node:assert/strict');
const {once} = require('node:events');
const {setTimeout: sleep} = require('node:timers/promises');
const Watchpack = require(process.argv[2] || 'watchpack');

async function run(mode) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'wp-17965-'));
  const marker = path.join(root, 'marker.js');
  const sibling = path.join(root, 'other.js');
  const file = path.join(root, 'theme.js');
  const past = new Date(Date.now() - 60000);
  for (const p of [marker, sibling, file]) {
    if (mode === 'between' && p === file) continue;
    fs.writeFileSync(p, 'before');
    fs.utimesSync(p, past, past);
  }
  let armed = false;
  const events = [];
  const watcher = new Watchpack({
    aggregateTimeout: 25, poll: 200, followSymlinks: false,
    ignored(p) {
      if (armed && p === sibling) {
        armed = false;
        attach();
      }
      return false;
    },
  });
  watcher.on('remove', p => events.push('remove ' + path.basename(p)));
  watcher.on('change', p => events.push('change ' + path.basename(p)));
  watcher.on('aggregated', (changed, removed) => {
    for (const p of removed) events.push('deleted ' + path.basename(p));
    for (const p of changed) events.push('changed ' + path.basename(p));
  });
  let start;
  function attach() {
    watcher.watch({files: [marker, file], startTime: start});
  }
  try {
    watcher.watch({files: [marker], startTime: Date.now()});
    await once(watcher, 'ready');
    await sleep(40);
    watcher.pause();
    start = Date.now();
    if (mode === 'between') {
      fs.writeFileSync(file, 'before');
      await sleep(65);
    }
    assert.equal(fs.readFileSync(file, 'utf8'), 'before');
    fs.unlinkSync(file);
    await sleep(260);
    assert.deepEqual(events, []);
    if (mode === 'busy') armed = true;
    else attach();
    await sleep(750);
    assert(!armed);
    console.log(mode, events);
    assert.deepEqual(events, ['remove theme.js', 'deleted theme.js']);
    fs.writeFileSync(file, 'after');
    await sleep(450);
    assert.deepEqual(events.slice(2), ['change theme.js', 'changed theme.js']);
  } finally {
    watcher.close();
    fs.rmSync(root, {recursive: true, force: true});
  }
}
(async () => {
  for (const mode of ['idle', 'busy', 'between']) await run(mode);
})();
