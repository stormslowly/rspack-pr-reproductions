import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, unlinkSync, constants } from 'node:fs';
import { join, resolve } from 'node:path';

const revisions = [
  '0fc2ea2bce167f962a61ba6a9d9910e84565f569',
  'c57c8c3f579912d5314bb54009450949d83dd5a7',
];

for (const [i, sha] of revisions.entries()) {
  const cwd = resolve(process.argv[i + 2]);
  assert.equal(execFileSync('git', ['rev-parse', 'HEAD'], { cwd, encoding: 'utf8' }).trim(), sha);
  const examples = join(cwd, 'crates/rspack_watcher/examples');
  mkdirSync(examples, { recursive: true });
  const src = join(examples, 'fd_pressure.rs');
  copyFileSync(new URL('fd_pressure.rs', import.meta.url), src, constants.COPYFILE_EXCL);
  const target = join(cwd, 'target');
  try {
    execFileSync('cargo', ['build', '--locked', '-q', '-p', 'rspack_watcher',
      '--example', 'fd_pressure', '--target-dir', target], { cwd, stdio: 'inherit' });
  } finally {
    unlinkSync(src);
  }
  for (const available of [8, 2]) {
    const temp = mkdtempSync(join(tmpdir(), 'watch-edit-'));
    const run = spawnSync('bash', ['-ec', 'ulimit -c 0; ulimit -Sn 128; exec "$1" "$2"',
      'probe', join(target, 'debug/examples/fd_pressure'), String(available)], {
      cwd, encoding: 'utf8', timeout: 10000, env: { ...process.env, TMPDIR: temp },
    });
    rmSync(temp, { recursive: true });
    console.log(sha, run.signal ?? run.status, run.stdout, run.stderr);
    if (run.error) throw run.error;
    if (i === 0 || available === 8) {
      assert.equal(run.status, 0);
      assert.match(run.stdout, /change\naggregate\nclosed/);
    } else {
      assert.equal(run.signal, 'SIGABRT');
      assert.match(run.stderr, /initialize shared mio timer: .*Too many open files/);
      assert.doesNotMatch(run.stdout, /aggregate/);
    }
  }
}
