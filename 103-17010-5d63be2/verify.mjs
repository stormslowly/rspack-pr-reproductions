import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const base = 'd1f223786fcccf34caee742df84a9ed7e417c836';
const head = '5d63be2484dfa1bb59deccf9a3452bb215c98268';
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

const example = 'review_17010_retired_ancestors';
const control = run('RSPACK_BASE', base, 'base');
const reviewed = run('RSPACK_HEAD', head, 'head');
assert.deepEqual(control.directoryWatchers, [0, 0, 0]);
assert.deepEqual(reviewed.directoryWatchers, control.directoryWatchers);
assert.deepEqual(reviewed.registered, control.registered);
assert.deepEqual(control.registered, [0, 0, 0]);
assert.deepEqual(control.indexed, [0, 0, 0]);
assert.deepEqual(reviewed.indexed, [16, 32, 48]);
