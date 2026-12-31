import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { constants, copyFileSync, mkdirSync, unlinkSync } from 'node:fs';
import { join, resolve } from 'node:path';

const revisions = [
  '34809760ea7d6277bfc18ad9de71a73376f94942',
  'a392eaf10d3040dd9585f1c4537fa8212b248318',
];
assert.equal(process.platform, 'linux');
assert.equal(process.argv.length, 4, 'node verify.mjs BASE_WORKTREE HEAD_WORKTREE');

function check(binary, timeout) {
  const output = execFileSync(binary, [String(timeout)], { encoding: 'utf8', timeout: 30000 });
  const traces = output.trim().split('\n').map(line => JSON.parse(line));
  assert.equal(traces.length, 32);
  let split = 0;
  for (const [i, trace] of traces.entries()) {
    const [src, dst] = i % 2 ? ['b.js', 'a.js'] : ['a.js', 'b.js'];
    const raw = trace.filter(event => event !== 'batch+ctx');
    assert.deepEqual(raw.sort(), ['+' + dst, 'unlink:' + src], JSON.stringify(trace));
    assert.equal(trace.at(-1), 'batch+ctx');
    if (trace.length === 4) {
      assert.equal(trace[1], 'batch+ctx');
      if (split++ === 0) console.log('split example', trace);
    } else {
      assert.equal(trace.length, 3);
    }
  }
  console.log(timeout + ' ms:', split + '/32 split renames');
  return split;
}

const counts = [];
for (const [index, revision] of revisions.entries()) {
  const cwd = resolve(process.argv[2 + index]);
  const git = (...args) => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();
  assert.equal(git('rev-parse', 'HEAD'), revision);
  git('diff', '--exit-code', 'HEAD', '--', 'Cargo.lock', 'crates/rspack_watcher');
  console.log(revision);
  const name = 'rename_batches_18645';
  const examples = join(cwd, 'crates/rspack_watcher/examples');
  mkdirSync(examples, { recursive: true });
  const source = join(examples, name + '.rs');
  copyFileSync(new URL('./rename.rs', import.meta.url), source, constants.COPYFILE_EXCL);
  const target = join(cwd, 'target');
  try {
    execFileSync('cargo', [
      'build', '--locked', '-q', '-j', '10', '-p', 'rspack_watcher',
      '--example', name, '--target-dir', target,
    ], { cwd, stdio: 'inherit', env: { ...process.env, CARGO_PROFILE_DEV_DEBUG: '0' } });
  } finally {
    unlinkSync(source);
  }
  const binary = join(target, 'debug/examples', name);
  counts.push([check(binary, 0), check(binary, 5)]);
}

// Compare rates because the exact ordering depends on scheduling.
const [[baseZero, baseFive], [headZero, headFive]] = counts;
assert(headZero >= baseZero + 6, 'no material increase in split zero-timeout batches');
assert(headZero >= Math.max(baseFive, headFive) + 6, 'the 5 ms control also split frequently');
