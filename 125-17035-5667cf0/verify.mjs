import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const base = '73d3116be8b82cd9b7ab363004f973ec56577757';
const head = '5667cf0a4c1676edda0296db23755a3638007b85';
const wired = '7a745cb6998cc06da36a87565a286f7bef2e3779';
function run(variable, commit, mode, expected) {
  const cwd = resolve(process.env[variable]);
  const exec = (command, args, extra={}) => execFileSync(command,args,{cwd,encoding:'utf8',...extra});
  assert.equal(exec('git',['rev-parse','HEAD']).trim(),commit);
  exec('git',['diff','--quiet','HEAD','--','crates/rspack_watcher/src']);
  const examples=join(cwd,'crates/rspack_watcher/examples');
  mkdirSync(examples,{recursive:true});
  const name='retained_file_window_' + mode;
  const file=join(examples,name+'.rs');
  const input = f => readFileSync(join(here, f+'.inc'),'utf8');
  writeFileSync(file,'include!(concat!(env!("CARGO_MANIFEST_DIR"),"/src/lib.rs"));\n'+input('common')+input(mode),{flag:'wx'});
  try {
    const result=JSON.parse(exec('cargo',['run','--quiet','--locked','-p','rspack_watcher','--example',name],{env:{...process.env,CARGO_TARGET_DIR:join(cwd,'target')},stdio:['ignore','pipe','inherit']}));
    console.log(commit.slice(0,10),mode, result);
    assert.deepEqual(result,{staleEvents:expected,realEdit:true});
  } finally {unlinkSync(file);}
}
execFileSync(process.execPath,[join(here,'watchpack.cjs')],{stdio:'inherit'});
run('RSPACK_BASE',base,'public',0);
run('RSPACK_HEAD',head,'public',0);
run('RSPACK_HEAD',head,'staged',1);
if(process.env.RSPACK_WIRED) run('RSPACK_WIRED',wired,'public',1);
