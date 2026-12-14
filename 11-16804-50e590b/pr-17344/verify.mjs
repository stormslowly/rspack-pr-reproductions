import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const [base, head] = process.argv.slice(2);
assert.ok(base && head, 'Usage: node verify.mjs BASE.node HEAD.node');
const fixture = fileURLToPath(new URL('../verify.mjs', import.meta.url));
for (const [side, binary] of [['base', base], ['head', head]]) {
  const result = JSON.parse(execFileSync(process.execPath, [
    fixture, '--worker', path.resolve(binary),
  ], { encoding: 'utf8', timeout: 20000 }));
  console.log(side, result);
  const expected = side === 'base' ? ['unresolved-package'] : [];
  assert.deepEqual(result.changed, expected);
  assert.deepEqual(result.raw, expected);
  assert.deepEqual(result.removed, []);
}
