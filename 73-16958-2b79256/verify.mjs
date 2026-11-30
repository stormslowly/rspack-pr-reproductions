import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';

const repo = process.argv[2] || process.env.RSPACK_REPO;
if (!repo || process.platform !== 'linux') {
  throw new Error('Run on Linux with: node verify.mjs /path/to/rspack');
}
const sourceRepo = resolve(repo);
const reviewed = '2b7925673c1b19fc17f13426b03e098a05b7236d';
const mergeBase = '44b3bfd386c9f037c6d67b45f769a36aa32aebf7';
const regression = '77547f9a4633d799cca11db163b7f640a7582a85';
const originalTarget = 'time_info_contracts';
const strictTarget = 'time_info_strict_gate';
const testPath = `crates/rspack_watcher_testing/tests/${originalTarget}.rs`;
const testName = 'batch_file_registration_exposes_timestamp_before_ignored_finishes';
const reviewedTest = git('show', `${reviewed}:${testPath}`);
const timeoutLine = 'let _ = tokio::time::timeout(Duration::from_secs(5), allow.notified()).await;';
assert.equal(reviewedTest.split(timeoutLine).length, 2);
const strictTest = reviewedTest.replace(timeoutLine, 'allow.notified().await;');
const scratch = mkdtempSync(join(tmpdir(), 'rspack-16958-'));

function git(...args) {
  return execFileSync('git', ['-C', sourceRepo, ...args], { encoding: 'utf8' });
}

function buildTests(label, revision) {
  const work = join(scratch, label);
  mkdirSync(work);
  const archive = join(work, 'sources.tar');
  git('archive', '-o', archive, revision, '.cargo', 'crates', 'xtask', 'Cargo.lock',
    'Cargo.toml', 'rust-toolchain.toml', 'README.md', 'package.json');
  execFileSync('tar', ['-xf', archive, '-C', work]);
  unlinkSync(archive);

  const test = join(work, testPath);
  if (existsSync(test)) {
    assert.equal(readFileSync(test, 'utf8'), reviewedTest);
  } else {
    writeFileSync(test, reviewedTest, { flag: 'wx' });
  }
  writeFileSync(join(dirname(test), `${strictTarget}.rs`), strictTest, { flag: 'wx' });
  const build = execFileSync('cargo', ['test', '--locked', '-p', 'rspack_watcher_testing',
    '--test', originalTarget, '--test', strictTarget, '--no-run', '--message-format=json'],
  {
    cwd: work,
    env: { ...process.env, CARGO_TARGET_DIR: join(work, 'target') },
    encoding: 'utf8', maxBuffer: 32 * 1024 * 1024,
  });
  const binaries = new Map();
  for (const line of build.trim().split('\n')) {
    const item = JSON.parse(line);
    if (item.reason === 'compiler-artifact' && item.executable) {
      binaries.set(item.target.name, item.executable);
    }
  }
  assert.ok(binaries.has(originalTarget) && binaries.has(strictTarget));
  return binaries;
}

function check(label, executable, delayed, shouldReject) {
  const trace = join(scratch, 'rename.trace');
  const syscalls = 'rename,renameat,renameat2';
  const args = ['-f', '-qq', '-e', `trace=${syscalls}`, '-o', trace];
  if (delayed) args.push('-e', `inject=${syscalls}:delay_exit=5500ms`);
  const run = spawnSync('strace', [...args, executable, '--exact', testName],
    { encoding: 'utf8', timeout: 30_000 });
  if (run.error) throw run.error;
  const output = run.stdout + run.stderr;
  const rename = readFileSync(trace, 'utf8').split('\n')
    .find(line => /rename(?:at2?)?\(.*replacement\.tmp.*config\/item0\.txt.*\)\s+= 0/.test(line));
  assert.ok(rename, `Missing successful replacement: ${output}`);
  assert.equal(rename.includes('(DELAYED)'), delayed);
  assert.equal(run.status, shouldReject ? 101 : 0, output);
  if (shouldReject) {
    const snapshot = output.split('\n').find(line => line.startsWith('first file timestamp must'));
    assert.ok(snapshot?.includes('/config/initial.txt') && !snapshot.includes('/config/item0.txt'), output);
  } else {
    assert.match(output, /test result: ok\. 1 passed; 0 failed/);
  }
  console.log(`${label}: ${shouldReject ? 'FAIL (edited file missing)' : 'PASS'}`);
}

for (const [label, revision] of [['merge base', mergeBase], ['reviewed', reviewed], ['known regression', regression]]) {
  const binaries = buildTests(label, revision);
  const broken = revision === regression;
  check(`${label}, original test, normal return`, binaries.get(originalTarget), false, broken);
  check(`${label}, original test, delayed return`, binaries.get(originalTarget), true, false);
  check(`${label}, explicit gate, delayed return`, binaries.get(strictTarget), true, broken);
}
rmSync(scratch, { recursive: true });
