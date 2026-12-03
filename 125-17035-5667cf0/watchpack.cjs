const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { once } = require("node:events");
const { setTimeout: wait } = require("node:timers/promises");
const pkg = process.env.WATCHPACK_ROOT || "watchpack";
assert.equal(require(pkg + "/package.json").version, "2.6.4");
const Watchpack = require(pkg);
async function main() {
    const temp = fs.mkdtempSync(path.join(os.tmpdir(), "retained-file-"));
    const dir = path.join(temp,"catalog");
    const file = path.join(dir,"entry.js");
    fs.mkdirSync(dir);
    fs.writeFileSync(file, "first");
    const now = Date.now();
    for (const p of [file,dir]) fs.utimesSync(p, (now-60000)/1000, (now-60000)/1000);
    const options = {aggregateTimeout:15};
    const a = new Watchpack(options);
    const b = new Watchpack(options);
    const check = wp => once(wp,"aggregated",{signal:AbortSignal.timeout(5000)});
    try {
        const initial = check(a);
        a.watch({files:[file],directories:[],startTime:now-120000});
        assert.ok((await initial)[0].has(file));
        a.pause();
        let stale=0;
        b.on("aggregated",changes=>{ if(changes.has(file)) stale++; });
        b.watch({files:[file],directories:[dir],startTime:now});
        a.close();
        await wait(450);
        const before=stale;
        const update=check(b);
        fs.writeFileSync(file,"real edit");
        assert.ok((await update)[0].has(file));
        console.log(JSON.stringify({staleEvents:before,realEdit:true}));
        assert.equal(before,0);
    } finally { a.close(); b.close(); fs.rmSync(temp,{recursive:true}); }
}
main().catch(e=>{ console.error(e);process.exitCode=1; });
