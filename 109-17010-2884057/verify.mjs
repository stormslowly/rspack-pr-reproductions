import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const base = 'd1f223786fcccf34caee742df84a9ed7e417c836';
const head = '288405782c1d7c3060b4d56fc3d14a41c4ec983a';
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


const example = 'pr17010_recreated_file';
const mtime = 1600000060125;
const baseResult = run('RSPACK_BASE', base, 'base');
const headResult = run('RSPACK_HEAD', head, 'head');
assert.deepEqual(baseResult.file, { removed: [null], pending: [mtime], delivered: [mtime] });
assert.deepEqual(baseResult.missing, { removed: [null], pending: [null], delivered: [mtime] });
assert.deepEqual(headResult.file, {
  removed: [null, null],
  pending: [mtime, null],
  delivered: [mtime, mtime],
});
assert.deepEqual(headResult.missing, {
  removed: [null, null],
  pending: [null, null],
  delivered: [mtime, mtime],
});
if (process.env.RSPACK_PREVIOUS) {
  assert.deepEqual(run('RSPACK_PREVIOUS', '5d63be2484dfa1bb59deccf9a3452bb215c98268', 'head'), headResult);
}
