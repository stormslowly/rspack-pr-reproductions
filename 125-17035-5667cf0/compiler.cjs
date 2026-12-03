// Run from Node.js with a matching Rspack JS package and Linux native binding.
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const assert = require("node:assert/strict");
const { setTimeout: wait } = require("node:timers/promises");

async function main() {
  const mode=process.argv[2];
  assert.ok(["watchpack","native"].includes(mode));
  const {rspack}=require(path.join(process.env.RSPACK_CORE,"dist/index.js"));
  const tmp=fs.mkdtempSync(path.join(os.tmpdir(),"compiler-retained-file-"));
  const catalog=path.join(tmp,"catalog");
  fs.mkdirSync(catalog);
  const file=path.join(catalog,"entry.js");
  const loader=path.join(tmp,"catalog-loader.cjs");
  const output=path.join(tmp,"dist");
  fs.writeFileSync(file,'module.exports = "initial";');
  fs.writeFileSync(loader,`module.exports = function(source) { if (source.includes("edited")) this.addContextDependency(this.context); return source; }`);
  const aged=(Date.now()-60000)/1000;
  for(const p of [file,loader,catalog,tmp]) fs.utimesSync(p,aged,aged);
  const compiler=rspack({context:tmp,entry:"./catalog/entry.js",mode:"development",cache:false,devtool:false,
    experiments:{nativeWatcher:mode==="native"}, output:{path:output,filename:"main.js",library:{type:"commonjs2"}},
    module:{rules:[{test:/entry\.js$/,use:[loader]}]}});
  const registrations=[];
  const adapter=compiler.watchFileSystem;
  const watch=adapter.watch.bind(adapter);
  adapter.watch=function(files,dirs,missing,start,...rest) {
    const result=watch(files,dirs,missing,start,...rest);
    registrations.push({catalog:new Set(dirs).has(catalog),start,entryMtime:fs.statSync(file).mtimeMs,changes:[...(compiler.modifiedFiles||[])].map(p=>path.relative(tmp,p))});
    return result;
  };
  const errors=[];
  const watching=compiler.watch({aggregateTimeout:250},(err,stats)=>{
    if(err||stats.hasErrors()) errors.push(String(err||stats.toString({errors:true})));
  });
  async function until(predicate) {
    const end=Date.now()+10000;
    while(!predicate()) {
      if(errors.length) throw Error(errors.join("\n"));
      if(Date.now()>end) throw Error(JSON.stringify(registrations));
      await wait(15);
    }
  }
  try {
    await until(()=>registrations.length>0);
    await wait(400);
    const editIndex=registrations.length;
    fs.writeFileSync(file,'module.exports = "edited";');
    await until(()=>registrations.slice(editIndex).some(r=>r.catalog));
    const firstContext=registrations.findIndex(r=>r.catalog);
    await wait(1100);
    const extra=registrations.slice(firstContext+1);
    const value=require(path.join(output,"main.js"));
    console.log(JSON.stringify({mode,adapter:adapter.constructor.name,rspack:require(path.join(process.env.RSPACK_CORE,"package.json")).version,registrations,extra:extra.length,output:value}));
    assert.equal(value,"edited");
    assert.ok(registrations[firstContext].start>registrations[firstContext].entryMtime);
    assert.equal(extra.length,mode==="native"?1:0);
    if(mode==="native") assert.ok(extra[0].changes.includes("catalog/entry.js"));
  } finally {
    await new Promise((res,rej)=>watching.close(e=>e?rej(e):res()));
    await new Promise((res,rej)=>compiler.close(e=>e?rej(e):res()));
    fs.rmSync(tmp,{recursive:true,force:true});
  }
}
main().catch(e=>{console.error(e);process.exitCode=1;});
