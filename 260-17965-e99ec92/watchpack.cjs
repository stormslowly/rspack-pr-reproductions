const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const assert = require('node:assert/strict');
const {once} = require('node:events');
const {setTimeout: sleep} = require('node:timers/promises');
const Watchpack = require(process.argv[2] || 'watchpack');

async function run(mode) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'wp-17965-'));
  const sibling = path.join(root, 'sibling.js');
  const file = path.join(root, 'theme.js');
  fs.writeFileSync(sibling, 'before');
  const events = [];
  let armed = false;
  let startTime;
  let inode;
  const watcher = new Watchpack({
    aggregateTimeout: 40, poll: 500, followSymlinks: false,
    ignored(p) {
      if (armed && p === sibling) {
        armed = false;
        register();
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
  function register() {
    fs.writeFileSync(file, 'generated');
    assert.equal(fs.readFileSync(file, 'utf8'), 'generated');
    inode = fs.statSync(file).ino;
    if (mode !== 'readable') {
      fs.chmodSync(root, 0o600);
      assert.throws(() => fs.lstatSync(file), {code: 'EACCES'});
      assert(fs.readdirSync(root).includes('theme.js'));
    }
    watcher.watch({files: [file], missing: [], startTime});
    setTimeout(() => fs.chmodSync(root, 0o700), 200);
  }
  try {
    watcher.watch({missing: [file], startTime: Date.now()});
    await once(watcher, 'ready');
    await sleep(60);
    watcher.pause();
    startTime = Date.now();
    await sleep(570);
    if (mode === 'idle') register();
    else armed = true;
    await sleep(1350);
    assert(!armed);
    assert.equal(fs.statSync(file).ino, inode);
    console.log(mode, events);
    assert.deepEqual(events, ['change theme.js', 'changed theme.js']);
    fs.unlinkSync(file);
    await sleep(720);
    assert.deepEqual(events.slice(2), ['remove theme.js', 'deleted theme.js']);
  } finally {
    fs.chmodSync(root, 0o700);
    watcher.close();
    fs.rmSync(root, {recursive: true, force: true});
  }
}
Promise.all(['busy', 'idle', 'readable'].map(run)).catch(e => {console.error(e);process.exitCode=1});
