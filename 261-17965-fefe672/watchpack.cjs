const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const assert = require('node:assert/strict');
const {once} = require('node:events');
const {setTimeout: sleep} = require('node:timers/promises');
const Watchpack = require(process.argv[2] || 'watchpack');

async function run(poll, denied) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'wp-17965-'));
  const file = path.join(root, 'theme.js');
  const events = [];
  const watcher = new Watchpack({aggregateTimeout: 25, poll, followSymlinks: false});
  watcher.on('remove', p => events.push('remove ' + path.basename(p)));
  watcher.on('change', p => events.push('change ' + path.basename(p)));
  watcher.on('aggregated', (changed, removed) => {
    for (const p of removed) events.push('deleted ' + path.basename(p));
    for (const p of changed) events.push('changed ' + path.basename(p));
  });
  try {
    const startTime = Date.now();
    fs.writeFileSync(file, 'v1');
    assert.equal(fs.readFileSync(file, 'utf8'), 'v1');
    fs.unlinkSync(file);
    if (denied) {
      fs.chmodSync(root, 0o600);
      assert.throws(() => fs.lstatSync(file), {code: 'EACCES'});
    }
    assert.deepEqual(fs.readdirSync(root), []);
    watcher.watch({files: [file], startTime});
    await once(watcher, 'ready');
    await sleep(220);
    const before = events.splice(0);
    fs.chmodSync(root, 0o700);
    assert.throws(() => fs.lstatSync(file), {code: 'ENOENT'});
    await sleep(820);
    console.log({poll, denied, before, after: events.splice(0)});
    fs.writeFileSync(file, 'v2');
    await sleep(360);
    fs.unlinkSync(file);
    await sleep(360);
    console.log({poll, denied, control: events});
  } finally {
    fs.chmodSync(root, 0o700);
    watcher.close();
    fs.rmSync(root, {recursive: true, force: true});
  }
}
Promise.all([false, 100].flatMap(poll => [false, true].map(denied => run(poll, denied))))
  .catch(e => {console.error(e); process.exitCode=1});
