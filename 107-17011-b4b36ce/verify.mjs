import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { constants, copyFileSync, mkdirSync, mkdtempSync, rmSync, rmdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const [base, head] = process.argv.slice(2);
if (!base || !head) {
  throw new Error('Usage: node verify.mjs <merge-base checkout> <PR-head checkout>');
}
const revisions = [
  [base, 'd1f223786fcccf34caee742df84a9ed7e417c836', 8 * 1024 * 1024, false],
  [head, 'b4b36ce51d4bcbc5d959522f15591205200d13be', 0, true],
];

for (const [checkout, expectedSha, expectedGrowth, expectedOpaque] of revisions) {
  const cwd = resolve(checkout);
  const sha = execFileSync('git', ['rev-parse', 'HEAD'], { cwd, encoding: 'utf8' }).trim();
  assert.equal(sha, expectedSha);
  const examples = join(cwd, 'crates/rspack_resolver/examples');
  const created = mkdirSync(examples, { recursive: true });
  const name = 'pr17011_owned_fs_profile';
  const source = join(examples, `${name}.rs`);
  copyFileSync(new URL('./profile.rs', import.meta.url), source, constants.COPYFILE_EXCL);
  const target = mkdtempSync(join(tmpdir(), 'rspack-owned-fs-target-'));
  try {
    const output = execFileSync(process.execPath, [
      'scripts/allocative-driver.mjs', 'cargo', 'run', '--quiet', '--locked',
      '-p', 'rspack_resolver', '--example', name,
      '--features', 'allocative,rspack_paths/allocative',
      '--config', 'target."cfg(all())".rustflags=["--cfg=allocative"]',
    ], {
      cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'],
      env: { ...process.env, CARGO_TARGET_DIR: target },
    }).trim();
    console.log(`${sha.slice(0, 7)} ${output}`);
    const result = /empty=(\d+) large=(\d+) growth=(\d+) opaque_fs=(true|false)/.exec(output);
    assert.ok(result, output);
    assert.equal(Number(result[2]) - Number(result[1]), expectedGrowth);
    assert.equal(Number(result[3]), expectedGrowth);
    assert.equal(result[4], String(expectedOpaque));
  } finally {
    rmSync(source);
    if (created) rmdirSync(examples);
    rmSync(target, { recursive: true, force: true });
  }
}
