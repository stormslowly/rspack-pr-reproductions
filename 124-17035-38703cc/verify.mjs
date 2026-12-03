import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const base = '73d3116be8b82cd9b7ab363004f973ec56577757';
const head = '38703cc9d50198cba99888f3687be36808ed9b6f';
const caseDir = dirname(fileURLToPath(import.meta.url));
const source = name => readFileSync(join(caseDir, name), 'utf8');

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
const example = 'pr17035_repeat_missing';
execFileSync(process.execPath, [join(caseDir, 'watchpack.mjs')], { stdio: 'inherit' });
const quiet = { initial: 0, firstRescan: 0, secondRescan: 0, markerChanged: true };
assert.deepEqual(run('RSPACK_BASE', base, 'legacy'), quiet);
assert.deepEqual(run('RSPACK_HEAD', head, 'legacy'), quiet);
assert.deepEqual(run('RSPACK_HEAD', head, 'staged'), { ...quiet, firstRescan: 1, secondRescan: 1 });
if (process.env.RSPACK_PREVIOUS) {
  assert.deepEqual(run('RSPACK_PREVIOUS', '5fdeebf7f33a3c90558597d403ae9fd3e7878bb7', 'staged'), { ...quiet, firstRescan: 1, secondRescan: 1 });
}
