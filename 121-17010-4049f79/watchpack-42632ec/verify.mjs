import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const base = 'd1f223786fcccf34caee742df84a9ed7e417c836';
const head = '42632ec4580f915e471ef98d89d522a87c75e033';
const caseDir = dirname(fileURLToPath(import.meta.url));
const source = name => readFileSync(join(name.endsWith('.inc') ? dirname(caseDir) : caseDir, name), 'utf8');

function run(variable, revision, mode) {
  assert.ok(process.env[variable], 'Set ' + variable + ' to a Rspack worktree');
  const cwd = resolve(process.env[variable]);
  const git = (...args) => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();
  assert.equal(git('rev-parse', 'HEAD'), revision);
  git('diff', '--quiet', 'HEAD', '--', 'crates/rspack_watcher/src');
  const examples = join(cwd, 'crates/rspack_watcher/examples');
  mkdirSync(examples, { recursive: true });
  const file = join(examples, example + '.rs');
  const program = source('probe.rs').replace('/* MODE */', source(mode + '.inc'));
  writeFileSync(file, program, { flag: 'wx' });
  try {
    const output = execFileSync('cargo', [
      'run', '--quiet', '--locked', '-p', 'rspack_watcher', '--example', example
    ], {
      cwd,
      encoding: 'utf8',
      env: { ...process.env, CARGO_TARGET_DIR: join(cwd, 'target') },
      stdio: ['ignore', 'pipe', 'inherit']
    });
    const result = JSON.parse(output.trim());
    console.log(mode, revision.slice(0, 10), JSON.stringify(result));
    return result;
  } finally {
    unlinkSync(file);
  }
}

const example = 'pr17010_ancestor_withdrawal_watchpack_parity';
const clean = { waited: false, afterRemoval: false, afterUpdate: false, idle: false };
const expected = { early: clean, concurrent: clean };
const failure = {
  early: clean,
  concurrent: { waited: true, afterRemoval: false, afterUpdate: true, idle: true },
};

execFileSync(process.execPath, [join(caseDir, 'watchpack.mjs')], { stdio: 'inherit' });
assert.deepEqual(run('RSPACK_BASE', base, 'legacy'), expected);
assert.deepEqual(run('RSPACK_HEAD', head, 'legacy'), expected);
assert.deepEqual(run('RSPACK_HEAD', head, 'staged'), failure);
if (process.env.RSPACK_PREVIOUS) {
  assert.deepEqual(run('RSPACK_PREVIOUS', '4049f793b1f73987051a048ebc45015ff05abd2e', 'staged'), failure);
}
