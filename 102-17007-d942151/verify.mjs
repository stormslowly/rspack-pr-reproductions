import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';

const script = fileURLToPath(import.meta.url);
const empty = [[], []];

async function waitFor(ready, description) {
  const deadline = Date.now() + 5000;
  while (!ready()) {
    assert.ok(Date.now() < deadline, 'Timed out waiting for ' + description);
    await delay(10);
  }
}

function isWatched(directory) {
  const inode = fs.statSync(directory, { bigint: true }).ino.toString(16);
  const needle = ' ino:' + inode + ' ';
  for (const fd of fs.readdirSync('/proc/self/fdinfo')) {
    try {
      const info = fs.readFileSync('/proc/self/fdinfo/' + fd, 'utf8');
      if (info.split('\n').some(line => line.startsWith('inotify ') && line.includes(needle))) return true;
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
  }
  return false;
}

async function observe(binding, root) {
  const { NativeWatcher } = createRequire(import.meta.url)(binding);
  const generated = process.env.REPRO_GENERATED_DIR;
  const project = path.dirname(generated);
  const control = path.join(root, 'control', 'source.js');
  const first = path.join(root, 'control', 'initial.js');
  const second = path.join(root, 'control', 'registered.js');
  const third = path.join(root, 'control', 'retry.js');
  const optional = path.join(generated, 'optional.js');
  fs.mkdirSync(generated, { recursive: true });
  fs.mkdirSync(path.dirname(control));
  for (const file of [control, first, second, third]) fs.writeFileSync(file, 'initial');
  const changed = new Set();
  const errors = [];
  const watcher = new NativeWatcher({ aggregateTimeout: 10 });
  function watch(added, missing = empty) {
    watcher.watch([added, []], empty, missing, BigInt(Date.now() - 5000), (err, result) => {
      if (err) errors.push(err.message.replaceAll(root, '<fixture>'));
      else for (const file of result.changedFiles) changed.add(file);
    }, () => {});
  }
  try {
    watch([control, first]);
    await waitFor(() => changed.has(first), 'the initial control registration');
    assert.equal(isWatched(project), false);
    watch([second], [[optional], []]);
    await waitFor(() => errors.length > 0 || changed.has(second), 'the registration during the rename');
    assert.ok(fs.existsSync(process.env.REPRO_PARKED_DIR) && !fs.existsSync(generated));

    watch([third]);
    await waitFor(() => changed.has(third), 'the next successful registration');
    const ancestorWatched = isWatched(project);
    changed.clear();
    fs.writeFileSync(path.join(process.env.REPRO_PARKED_DIR, 'optional.js'), 'export default 1;');
    fs.renameSync(process.env.REPRO_PARKED_DIR, generated);
    fs.appendFileSync(control, '\ncontrol');
    await waitFor(() => changed.has(control), 'the live control edit');
    if (!changed.has(optional)) await delay(1000);
    return { errors, ancestorWatched, generatedReported: changed.has(optional), controlReported: changed.has(control) };
  } finally {
    await watcher.close();
  }
}

assert.equal(process.platform, 'linux');
if (process.argv[2] === '--worker') {
  console.log(JSON.stringify(await observe(process.argv[3], process.argv[4])));
} else {
  assert.ok(process.argv[2] && process.argv[3], 'Usage: node verify.mjs BASE.node HEAD.node');
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'rspack-17007-race-'));
  try {
    const shim = path.join(scratch, 'move-directory.so');
    execFileSync('cc', ['-shared', '-fPIC', '-O2', '-Wall', '-Wextra', '-o', shim,
      path.join(path.dirname(script), 'move-directory.c'), '-ldl']);
    const results = {};
    for (const [side, binary] of [['base', process.argv[2]], ['head', process.argv[3]]]) {
      const root = path.join(scratch, side);
      const env = { ...process.env, LD_PRELOAD: shim,
        REPRO_GENERATED_DIR: path.join(root, 'project', 'generated'),
        REPRO_PARKED_DIR: path.join(root, 'parked') };
      const output = execFileSync(process.execPath, [script, '--worker', path.resolve(binary), root],
        { env, encoding: 'utf8', timeout: 20000 });
      results[side] = JSON.parse(output);
    }
    console.log(JSON.stringify(results));
    assert.equal(results.base.errors.length, 1);
    assert.match(results.base.errors[0], /No path was found.*<fixture>\/project\/generated/);
    assert.deepEqual(results.head.errors, []);
    for (const side of ['base', 'head']) assert.equal(results[side].controlReported, true);
    assert.equal(results.base.ancestorWatched, true);
    assert.equal(results.base.generatedReported, true);
    assert.equal(results.head.ancestorWatched, false);
    assert.equal(results.head.generatedReported, false);
  } finally {
    fs.rmSync(scratch, { recursive: true, force: true });
  }
}
