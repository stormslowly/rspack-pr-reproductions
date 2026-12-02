import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { realpathSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { MessageChannel, receiveMessageOnPort } from 'node:worker_threads';

function observe(resource) {
  const { port1, port2 } = new MessageChannel();
  function send(value) {
    port1.postMessage(value);
    return receiveMessageOnPort(port2).message;
  }
  function result(operation) {
    try {
      return operation().descriptionFileData.name;
    } catch (error) {
      if (error.name !== 'DataCloneError') throw error;
      return error.name;
    }
  }
  try {
    const clone = result(() => structuredClone(resource));
    const message = result(() => send(resource));
    const plain = { ...resource, descriptionFileData: { ...resource.descriptionFileData } };
    return { clone, message, plainMessage: result(() => send(plain)) };
  } finally {
    port1.close();
    port2.close();
  }
}

const script = fileURLToPath(import.meta.url);

function runIn(worktree) {
  const stdout = execFileSync(process.execPath, [script, '--probe', worktree], {
    encoding: 'utf8',
  });
  return JSON.parse(stdout);
}

async function probe(worktree) {
  const root = realpathSync(worktree);
  const binding = realpathSync(path.join(root, 'crates/node_binding/rspack.linux-x64-gnu.node'));
  process.env.NAPI_RS_NATIVE_LIBRARY_PATH = binding;
  const { rspack } = await import(pathToFileURL(path.join(root, 'packages/rspack/dist/index.js')));
  let observed;
  const { error, stats } = await new Promise(resolve => {
    rspack({
      context: path.dirname(script),
      entry: './entry.js',
      mode: 'development',
      devtool: false,
      plugins: [{
        apply(compiler) {
          compiler.hooks.shouldEmit.tap('InspectMetadata', () => false);
          compiler.hooks.normalModuleFactory.tap('InspectMetadata', factory => {
            factory.hooks.createModule.tap('InspectMetadata', ({ resourceResolveData }) => {
              if (resourceResolveData.path === path.join(path.dirname(script), 'entry.js')) {
                observed = observe(resourceResolveData);
                // Let the same exception leave the hook as it would in an existing plugin.
                structuredClone(resourceResolveData);
              }
            });
          });
        },
      }],
    }, (error, stats) => resolve({ error, stats }));
  });
  assert.ok(createRequire(import.meta.url).cache[binding], 'the requested native binding must be loaded');
  assert.ok(observed, 'the entry must reach the createModule tap');
  const failure = error?.message ?? (stats.hasErrors() ? stats.toString({ all: false, errors: true }) : '');
  if (failure) assert.match(failure, /DataCloneError|could not be cloned/i);
  return { ...observed, build: failure ? 'failed' : 'passed' };
}

if (process.argv[2] === '--probe') {
  console.log(JSON.stringify(await probe(process.argv[3])));
} else {
  assert.equal(process.argv.length, 4, 'Usage: node verify.mjs BASE_WORKTREE HEAD_WORKTREE');
  const base = runIn(process.argv[2]);
  const head = runIn(process.argv[3]);
  console.log('base', base);
  console.log('head', head);
  assert.deepEqual(base, {
    clone: 'metadata-fixture', message: 'metadata-fixture', plainMessage: 'metadata-fixture', build: 'passed',
  });
  assert.deepEqual(head, {
    clone: 'DataCloneError', message: 'DataCloneError', plainMessage: 'metadata-fixture', build: 'failed',
  });
}
