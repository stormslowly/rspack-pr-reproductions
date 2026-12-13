import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { constants, copyFileSync, unlinkSync } from 'node:fs';
import { join, resolve } from 'node:path';

assert.equal(process.platform, 'linux');
const revisions = [
  '1d8ceb9dff1fda8e7eb4e6dc3bfa82ce54c2460d',
  'fe886b06ead36f7294804b080698496298f14757',
];
assert.equal(process.argv.length, 4, 'Usage: node verify.mjs BASE_WORKTREE HEAD_WORKTREE');
const times = [];
for (const [index, revision] of revisions.entries()) {
  const cwd = resolve(process.argv[index + 2]);
  assert.equal(execFileSync('git', ['rev-parse', 'HEAD'], { cwd, encoding: 'utf8' }).trim(), revision);
  const test = join(cwd, 'crates/rspack_watcher_testing/tests/repro156_context.rs');
  copyFileSync(new URL('./context.rs', import.meta.url), test, constants.COPYFILE_EXCL);
  try {
    const target = process.env.CARGO_TARGET_DIR || join(cwd, 'target');
    const env = { ...process.env, CARGO_TARGET_DIR: join(target, revision) };
    const samples = [];
    for (let trial = 0; trial < 3; trial++) {
      const output = execFileSync('cargo', [
        '--config', 'profile.test.package.rspack_watcher.opt-level=3', 'test', '--locked',
        '-p', 'rspack_watcher_testing', '--test', 'repro156_context', '--', '--nocapture',
      ], { cwd, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] });
      const rows = [...output.matchAll(/directories=(\d+) milliseconds=(\d+)/g)];
      assert.deepEqual(rows.map(row => row[1]), ['8000', '32000']);
      console.log(revision.slice(0, 7), ...rows.map(row => row[0]));
      samples.push(Number(rows[1][2]));
    }
    times.push(samples.sort((a, b) => a - b)[1]);
  } finally {
    unlinkSync(test);
  }
}
console.log('Median milliseconds at 32000 directories (base, head):', ...times);
assert.ok(times[1] > 1.5 * times[0], 'Expected a material slowdown at 32000 directories');
