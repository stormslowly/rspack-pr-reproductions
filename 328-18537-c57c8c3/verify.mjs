import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { resolve } from 'node:path';

const args = [
  'check', '--locked', '-q', '-Zbuild-std=std,panic_abort',
  '--target', 'armv7-unknown-linux-gnueabihf', '-p', 'rspack_watcher',
];
const revisions = [
  '0fc2ea2bce167f962a61ba6a9d9910e84565f569',
  'c57c8c3f579912d5314bb54009450949d83dd5a7',
];

for (const [i, sha] of revisions.entries()) {
  const cwd = resolve(process.argv[i + 2]);
  assert.equal(execFileSync('git', ['rev-parse', 'HEAD'], { cwd, encoding: 'utf8' }).trim(), sha);
  const run = spawnSync('cargo', args, { cwd, encoding: 'utf8' });
  if (run.error) throw run.error;
  console.log(sha, run.status, run.stderr);
  if (i === 0) {
    assert.equal(run.status, 0);
  } else {
    assert.equal(run.status, 101);
    assert.match(run.stderr, /error\[E0277\].*i32: .*From<u32>/);
    assert.match(run.stderr, /rspack_watcher\/src\/timer\/linux\.rs:96/);
    assert.match(run.stderr, /libc::c_long::from\(duration.subsec_nanos\(\)\)/);
  }
}
