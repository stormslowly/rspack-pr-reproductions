import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const args = process.argv.slice(2);
const binary = 'rspack.linux-x64-gnu.node';
if (args.length && (args.length !== 3 || args[0] !== '--live')) {
  throw new Error('Usage: node verify.mjs [--live BASE.node HEAD.node]');
}
const engines = {
  base: resolve(args[1] ?? `base/${binary}`),
  head: resolve(args[2] ?? `head/${binary}`),
  webpack: 'webpack',
};
const expected = {
  resolved: 'node_modules/transport/client/index.js',
  bundled: 'directory entry',
  directIgnored: false,
  directDirectory: 'node_modules/transport/client/index.js',
};
const runner = fileURLToPath(new URL('run.mjs', import.meta.url));
for (const [label, engine] of Object.entries(engines)) {
  const output = execFileSync(process.execPath, [runner, engine], { encoding: 'utf8' });
  const observed = JSON.parse(output);
  console.log(label, observed);
  const expectedResult = label === 'head' ? { ...expected, resolved: false, bundled: {} } : expected;
  assert.deepEqual(observed, expectedResult, label);
}
