import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, unlinkSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const checkout = process.argv[2] || process.env.RSPACK_REPO;
if (process.platform !== 'linux' || !checkout) {
  throw new Error('Run on Linux with: node verify.mjs /path/to/rspack');
}

const repo = resolve(checkout);
const head = 'a75c2bf2c27de9d69d802497f73c5c287712e78e';
const base = '44b3bfd386c9f037c6d67b45f769a36aa32aebf7';
const regression = '59c70baeb287ea48ad5b8dc6fa23e1ca085f3ae8';
const tests = 'crates/rspack_watcher_testing/tests';
const name = 'expanding_child_context_to_parent_preserves_observed_removal_safe_time';
const source = git('show', `${head}:${tests}/time_info_contracts.rs`);
const writeLeaf = 'write_with_mtime(&leaf, "item-v1", old_mtime);';
assert.equal(source.split(writeLeaf).length, 2);
const control = source.replace(writeLeaf,
  'write_with_mtime(&leaf, "item-v1", old_mtime + Duration::from_millis(123));');
const scratch = mkdtempSync(join(process.cwd(), '.rspack-16958-'));

function git(...args) {
  return execFileSync('git', ['-C', repo, ...args], { encoding: 'utf8' });
}

function build(label, sha) {
  const dir = join(scratch, label);
  mkdirSync(dir);
  const archive = join(dir, 'sources.tar');
  git('archive', '-o', archive, sha, '.cargo', 'crates', 'xtask', 'Cargo.lock',
    'Cargo.toml', 'rust-toolchain.toml', 'README.md', 'package.json');
  execFileSync('tar', ['-xf', archive, '-C', dir]);
  unlinkSync(archive);
  writeFileSync(join(dir, tests, 'reviewed_contract.rs'), source, { flag: 'wx' });
  writeFileSync(join(dir, tests, 'millisecond_contract.rs'), control, { flag: 'wx' });
  const output = execFileSync('cargo', [
    'test', '--locked', '-p', 'rspack_watcher_testing', '--test', 'reviewed_contract',
    '--test', 'millisecond_contract', '--no-run', '--message-format=json',
  ], {
    cwd: dir,
    env: { ...process.env, CARGO_TARGET_DIR: join(dir, 'target') },
    encoding: 'utf8',
    maxBuffer: 32 * 1024 * 1024,
  });
  const bins = new Map();
  for (const line of output.trim().split('\n')) {
    const event = JSON.parse(line);
    if (event.reason === 'compiler-artifact' && event.executable) {
      bins.set(event.target.name, event.executable);
    }
  }
  assert.ok(bins.has('reviewed_contract') && bins.has('millisecond_contract'));
  return bins;
}

function outcome(executable) {
  const run = spawnSync(executable, ['--exact', name], { encoding: 'utf8', timeout: 15_000 });
  if (run.error) throw run.error;
  const output = run.stdout + run.stderr;
  if (run.status === 0) {
    assert.match(output, /test result: ok\. 1 passed; 0 failed/);
    return 'pass';
  }
  assert.equal(run.status, 101, output);
  const assertion = output.split('\n').find(line =>
    line.startsWith('expanding watch from child to parent must preserve removal safe_time'));
  assert.match(assertion ?? '', />= [1-9]\d*:/, output);
  assert.match(assertion, /\/partials", OnlySafeTimeEntry \{ safe_time: 0 \}/, output);
  return 'caughtReset';
}

const results = [];
for (const [label, sha, trials] of [['base', base, 12], ['head', head, 12], ['historical', regression, 160]]) {
  const bins = build(label, sha);
  const reviewed = { pass: 0, caughtReset: 0 };
  const fractional = { pass: 0, caughtReset: 0 };
  for (let trial = 0; trial < trials; trial++) {
    reviewed[outcome(bins.get('reviewed_contract'))]++;
    fractional[outcome(bins.get('millisecond_contract'))]++;
  }
  const row = { label, sha, trials, reviewed, fractional };
  results.push(row);
  console.log(JSON.stringify(row));
}

for (const { label, trials, reviewed, fractional } of results) {
  if (label === 'historical') {
    assert.ok(reviewed.pass > 0 && reviewed.caughtReset > 0,
      'Both outcomes must occur to reproduce the intermittent false pass on this filesystem.');
    assert.equal(fractional.caughtReset, trials);
  } else {
    assert.equal(reviewed.pass, trials);
    assert.equal(fractional.pass, trials);
  }
}
rmSync(scratch, { recursive: true });
