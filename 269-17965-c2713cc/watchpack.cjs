const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const assert = require("node:assert/strict");
const { once } = require("node:events");
const { setTimeout: sleep } = require("node:timers/promises");
const Watchpack = require(process.argv[2]);
async function run(poll, mode) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "wp-17965-"));
  const src = path.join(root, "src");
  fs.mkdirSync(src);
  const link = path.join(src, "theme.js");
  const a = path.join(root, "a.js");
  const b = path.join(root, "b.js");
  const events = [];
  const w = new Watchpack({ poll, aggregateTimeout: 25, followSymlinks: false });
  w.on("change", p => events.push("raw " + path.basename(p)));
  w.on("remove", p => events.push("remove " + path.basename(p)));
  w.on("aggregated", (changes, removals) => {
    for (const p of changes) events.push("changed " + path.basename(p));
    for (const p of removals) events.push("deleted " + path.basename(p));
  });
  try {
    for (const [p,text] of [[a,"one"], [b,"two"]]) {
      fs.writeFileSync(p,text);
      fs.utimesSync(p,1600000000,1600000000);
    }
    fs.symlinkSync(a,link);
    await sleep(2200);
    w.watch({files:[link],startTime:Date.now()});
    await once(w,"ready");
    const ready = Date.now();
    const snap = () => w.getTimeInfoEntries().get(link)?.timestamp;
    const prev = snap();
    assert.equal(fs.readFileSync(link,"utf8"),"one");
    await sleep(100);
    assert.deepEqual(events,[]);
    if(mode==="edit") fs.writeFileSync(a,"two");
    if(mode==="atomic") {
      const next=path.join(root,"next");
      fs.symlinkSync(b,next);
      fs.renameSync(next,link);
    }
    if(mode==="swap") {
      fs.unlinkSync(link);
      await sleep(100);
      fs.symlinkSync(b,link);
    }
    assert(Date.now()-ready<500);
    assert.equal(fs.readFileSync(link,"utf8"),"two");
    await sleep(1400);
    const observed=events.splice(0);
    const after=snap();
    fs.unlinkSync(link);
    await sleep(810);
    console.log(JSON.stringify({poll,mode,prev,after,observed,control:events}));
  } finally {
    w.close();
    fs.rmSync(root,{recursive:true,force:true});
  }
}
Promise.all([false,600].flatMap(poll=>["edit","atomic","swap"].map(mode=>run(poll,mode)))).catch(err=>{console.error(err);process.exitCode=1;});
