import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const [basePath, headPath] = process.argv.slice(2);
if (!basePath || !headPath) {
  throw new Error('Usage: node verify.mjs <merge-base checkout> <PR-head checkout>');
}

const revisions = [
  ['base', basePath, 'd1f223786fcccf34caee742df84a9ed7e417c836'],
  ['head', headPath, 'b4b36ce51d4bcbc5d959522f15591205200d13be'],
];
const scratch = mkdtempSync(join(tmpdir(), 'rspack-borrowed-fs-'));

for (const [label, checkout, expected] of revisions) {
  const repo = resolve(checkout);
  const sha = execFileSync('git', ['-C', repo, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
  assert.equal(sha, expected);

  const project = join(scratch, label);
  mkdirSync(project);
  copyFileSync(new URL('./main.rs', import.meta.url), join(project, 'main.rs'));
  copyFileSync(join(repo, 'Cargo.lock'), join(project, 'Cargo.lock'));
  copyFileSync(join(repo, 'rust-toolchain.toml'), join(project, 'rust-toolchain.toml'));
  writeFileSync(join(project, 'entry.js'), 'export default 42;\n');
  writeFileSync(join(project, 'Cargo.toml'), `[package]
name = "borrowed-fs-consumer"
version = "0.1.0"
edition = "2021"

[[bin]]
name = "borrowed-fs-consumer"
path = "main.rs"

[features]
static-counter = []

[dependencies]
rspack_resolver = { path = ${JSON.stringify(join(repo, 'crates/rspack_resolver'))} }
async-trait = "=0.1.92"
tokio = { version = "=1.54.1", features = ["macros", "rt"] }
`);

  for (const mode of ['static', 'local']) {
    const args = ['run', '--quiet'];
    if (mode === 'static') args.push('--features', 'static-counter');
    const run = spawnSync('cargo', args, {
      cwd: project,
      env: { ...process.env, CARGO_TARGET_DIR: join(project, 'target') },
      encoding: 'utf8',
    });
    if (run.error) throw run.error;
    const prefix = `${label} ${sha.slice(0, 7)} / ${mode} counter`;
    if (label === 'head' && mode === 'local') {
      assert.equal(run.status, 101, run.stderr || run.stdout);
      assert.match(run.stderr, /error\[E0597\]: `counter` does not live long enough/);
      assert.match(run.stderr, /requires that `counter` is borrowed for `'static`/);
      console.log(`${prefix}: cargo exit 101\n${run.stderr.trim()}`);
    } else {
      assert.equal(run.status, 0, run.stderr);
      assert.equal(run.stdout.trim(), 'resolved ./entry to entry.js');
      console.log(`${prefix}: ${run.stdout.trim()}`);
    }
  }
}
rmSync(scratch, { recursive: true, force: true });
