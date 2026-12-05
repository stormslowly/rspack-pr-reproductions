const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { NativeWatcher } = require(process.env.RSPACK_BINDING);
const { performance } = require('node:perf_hooks');

async function trial(siblings) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'watch-one-file-'));
  const input = path.join(dir, 'manifest.json');
  const prefix = path.join(dir, 'asset-');
  for (let index = 0; index < siblings; index++) {
    fs.writeFileSync(prefix + index, '');
  }
  const startTime = Date.now() - 100;
  fs.writeFileSync(input, '{}');
  let siblingCalls = 0;
  const watcher = new NativeWatcher({
    aggregateTimeout: 20,
    followSymlinks: false,
    ignored(name) {
      if (name.startsWith(prefix)) siblingCalls++;
      return false;
    },
  });
  let timeout;
  try {
    const start = performance.now();
    await new Promise((resolve, reject) => {
      timeout = setTimeout(() => reject(Error('manifest change was not delivered')), 15000);
      watcher.watch([[input], []], [[], []], [[], []], BigInt(startTime),
        (err, batch) => {
          if (err) reject(err);
          else if (batch.changedFiles.includes(input)) resolve();
        }, () => {});
    });
    return { siblings, siblingCalls, deliveryMs: Math.round(performance.now() - start) };
  } finally {
    clearTimeout(timeout);
    await watcher.close();
    fs.rmSync(dir, { recursive: true });
  }
}
async function main() {
  for (const size of [0, 8192, 8192, 8192]) {
    const result = await trial(size);
    console.log(JSON.stringify(result));
    assert.equal(result.siblingCalls, process.argv[2] === 'full' ? size : 0);
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
