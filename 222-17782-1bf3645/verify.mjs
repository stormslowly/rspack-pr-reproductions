import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {resolve} from 'node:path';

const run = promisify(execFile);
assert.equal(process.platform, 'linux');
assert.notEqual(process.getuid(), 0);
const modes = ['missing', 'edit', 'virtual', 'change', 'link', 'gap', 'direct', 'locked'];

async function probe(tree, mode, head) {
  const {stdout} = await run(resolve(tree, 'pr17782'), [mode], {timeout: 15000});
  const lines = stdout.trim().split('\n');
  const start = lines.indexOf('trigger');
  const marker = lines.indexOf('marker');
  assert(start > 0 && marker > start, stdout);
  const events = lines.filter(line => !line.startsWith('snapshot '));
  const before = events.slice(0, events.indexOf('trigger'));
  const after = events.slice(events.indexOf('trigger') + 1, events.indexOf('marker'));
  const tail = lines.slice(marker + 1);
  assert.equal(tail.at(-1), 'pending ({}, {})', stdout);
  if (mode !== 'locked' || head) {
    assert(tail.includes('changed ready.js'), stdout);
    assert(tail.every(line => line.endsWith('ready.js') || line.startsWith('pending ')), stdout);
  }
  if (mode !== 'locked') assert.deepEqual(before, [], stdout);
  const snapshot = (name, initial = false) => (initial ? lines.slice(0, start) : lines.slice(start, marker))
    .find(line => line.startsWith('snapshot ' + name + ' '));
  if (mode === 'locked') {
    assert.match(before[0], /^error Permission denied/);
    assert.deepEqual(before.slice(1), head ? ['remove src', 'deleted src'] : []);
    if (head) {
      assert.match(snapshot('src', true), /dir=Some\(OnlySafeTimeEntry/);
      assert(after.includes('raw child.js') && after.includes('changed src'));
    }
  } else if (mode === 'gap' || mode === 'direct') {
    assert.match(snapshot('leaf'), /dir=Some\(Null\)/);
    assert(after.includes('remove leaf') && after.includes('deleted leaf'));
    const propagated = !head || mode === 'direct';
    assert.equal(after.includes('context leaf'), propagated);
    assert.equal(after.includes('changed src'), propagated);
  } else if (mode === 'link') {
    assert.equal(after.includes('raw child.js'), !head);
    assert.equal(after.includes('changed child.js'), !head);
    assert.equal(after.length === 0, head);
    assert.equal(snapshot('real.js').includes('Some(Entry'), !head);
  } else if (mode === 'edit') {
    assert(after.includes('changed src'));
    assert(after.includes(head ? 'raw child.js' : 'raw src'));
  } else {
    if (mode === 'missing' && head) {
      assert.match(snapshot('child.js', true), /Some\(Entry/);
      assert.match(snapshot('child.js'), /child.js None/);
    }
    assert.deepEqual(after, head && mode !== 'change' ? [] : ['context child.js', 'changed src']);
  }
  return [...before.map(x => x.startsWith('error ') ? 'EACCES' : x), '|', ...after].join(', ');
}
await Promise.all(modes.map(async mode => {
  const pair = await Promise.all([probe(process.argv[2], mode, false), probe(process.argv[3], mode, true)]);
  console.log(mode, JSON.stringify(pair));
}));
