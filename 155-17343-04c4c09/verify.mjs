import { execFileSync } from 'node:child_process';
import { copyFileSync, unlinkSync, constants } from 'node:fs';
import { join } from 'node:path';
import assert from 'node:assert/strict';

assert.equal(process.platform, 'linux');
const revisions = ['1d8ceb9dff1fda8e7eb4e6dc3bfa82ce54c2460d', '04c4c09eab49755cd20ac86eb3a9f87f46298ad7'];
for (const [i, revision] of revisions.entries()) {
  const cwd = process.argv[i + 2];
  assert.ok(cwd, 'Usage: node verify.mjs BASE_WORKTREE HEAD_WORKTREE');
  assert.equal(execFileSync('git', ['rev-parse', 'HEAD'], { cwd, encoding: 'utf8' }).trim(), revision);
  const test = join(cwd, 'crates/rspack_watcher_testing/tests/retained_17343.rs');
  copyFileSync(new URL('./retained.rs', import.meta.url), test, constants.COPYFILE_EXCL);
  try {
    const target = process.env.CARGO_TARGET_DIR || join(cwd, 'target');
    const env = { ...process.env, CARGO_TARGET_DIR: join(target, revision) };
    const output = execFileSync('cargo', ['test', '--locked', '-p', 'rspack_watcher_testing',
      '--test', 'retained_17343', '--', '--nocapture'], { cwd, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] });
    console.log(revision, output.match(/keep\.js .*/g));
    assert.match(output, /keep\.js before=true/);
    assert.ok(output.includes('keep.js after=' + (i === 0)));
  } finally {
    unlinkSync(test);
  }
}
