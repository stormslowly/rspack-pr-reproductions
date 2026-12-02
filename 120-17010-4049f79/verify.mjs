import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const base = 'd1f223786fcccf34caee742df84a9ed7e417c836';
const head = '4049f793b1f73987051a048ebc45015ff05abd2e';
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

const example = 'pr17010_missing_link_scan_time';
const mtime = 1600000000125;
const good = {
  bare: { before: mtime, added: 'context', removed: mtime },
  trailing: { before: mtime, added: mtime, removed: mtime },
};
assert.deepEqual(run('RSPACK_BASE', base, 'legacy'), good);
assert.deepEqual(run('RSPACK_HEAD', head, 'legacy'), good);
assert.deepEqual(run('RSPACK_PREVIOUS', '92ce14578bfbc44ec2fb6b1f18d149b48f3cb815', 'staged'), good);
assert.deepEqual(run('RSPACK_HEAD', head, 'staged'), {
  bare: { before: mtime, added: 'context', removed: null },
  trailing: { before: mtime, added: null, removed: null },
});
