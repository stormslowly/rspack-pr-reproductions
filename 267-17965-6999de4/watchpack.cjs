const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const assert = require('node:assert/strict');
const {once} = require('node:events');
const {setTimeout: sleep} = require('node:timers/promises');
const Watchpack = require(process.argv[2] || 'watchpack');

async function run(mode, poll) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wp-17965-'));
  const file = path.join(dir,'theme.js');
  const events = [];
  const watcher = new Watchpack({aggregateTimeout:25, poll, followSymlinks:false});
  watcher.on('remove', p => events.push('remove ' + path.basename(p)));
  watcher.on('change', p => events.push('change ' + path.basename(p)));
  watcher.on('aggregated', (changes, removals) => {
    for (const p of removals) events.push('deleted ' + path.basename(p));
    for (const p of changes) events.push('changed ' + path.basename(p));
  });
  try {
    fs.writeFileSync(file,'v1');
    const old = new Date(Date.now()-60000);
    fs.utimesSync(file,old,old);
    const startTime = Date.now();
    assert.equal(fs.readFileSync(file,'utf8'),'v1');
    await sleep(40);
    fs.writeFileSync(file, 'v2');
    if (mode !== 'readable') {
      fs.chmodSync(dir,0o600);
      assert.throws(()=>fs.lstatSync(file),{code:'EACCES'});
    }
    assert(fs.readdirSync(dir).includes('theme.js'));
    watcher.watch({files:[file],startTime});
    await once(watcher,'ready');
    await sleep(80);
    const before = events.splice(0);
    fs.chmodSync(dir,0o700);
    assert.equal(fs.readFileSync(file,'utf8'),'v2');
    await sleep(1300);
    const restored = events.splice(0);
    fs.writeFileSync(file,'v3');
    await sleep(620);
    fs.unlinkSync(file);
    await sleep(620);
    console.log({mode,poll,before,restored,controls:events});
  } finally {
    fs.chmodSync(dir,0o700);
    watcher.close();
    fs.rmSync(dir,{recursive:true,force:true});
  }
}
Promise.all(['denied','readable'].flatMap(m=>[false,350].map(p=>run(m,p))))
  .catch(err=>{console.error(err);process.exitCode=1});
