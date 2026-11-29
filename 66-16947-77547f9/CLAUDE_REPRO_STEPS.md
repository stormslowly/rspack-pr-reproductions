# Directory metadata changes delay a source edit behind resolver-miss recovery

A workspace has four nested directories, each with a watched `package.json`. Its resolver also watches a missing `optional.js` underneath each of 256 or 8,192 distinct candidate package directories below the deepest directory. There are zero context dependencies. Restoring directory mtimes, as when extracting generated files or synchronizing a working tree, should require no search for absent contexts.

The verifier restores the mtimes of the four real directories with `fs.utimesSync` and immediately writes to a previously untouched, explicitly watched source file. It measures elapsed time until the native watcher delivers the aggregate containing that exact source filename. A second series writes to a source file without touching any directories. Every timed iteration uses a different source filename, preventing a delayed notification for an earlier write from satisfying the measurement.

| Resolver candidates | Operation | Base medians (ms) | PR medians (ms) |
| --- | --- | --- | --- |
| 256 | Source edit alone | 2.52, 2.49, 2.53 | 2.49, 2.53, 2.48 |
| 256 | Four directory mtime changes and a source edit | 2.58, 2.54, 2.59 | 2.85, 2.90, 2.86 |
| 8,192 | Source edit alone | 2.53, 2.55, 2.48 | 2.49, 2.57, 2.54 |
| 8,192 | Four directory mtime changes and a source edit | 2.58, 2.61, 2.58 | 15.06, 16.27, 15.72 |

Each number is a process median after two warmups and nine timed samples, on the same Linux x86-64 machine with Node.js 22.22.3 and a 1 ms aggregation timeout. The two operations alternate order. The process order is base, PR, PR, base, base, PR for each fixture size. All notifications came from inotify and all expected source callbacks arrived.

The [recovery loop](https://github.com/web-infra-dev/rspack/blob/77547f9a4633d799cca11db163b7f640a7582a85/crates/rspack_watcher/src/watcher_manager.rs#L472-L486) collects every descendant watcher before testing whether it has an absent explicit context. Each of the directory events traverses the resolver candidates on the serial event-processing thread. The base scans only its set of absent contexts, which is empty throughout this case.

## Run on Linux

Run these commands in this case directory.

```sh
gh run download 46278241696 -R web-infra-dev/rspack -n bindings-x86_64-unknown-linux-gnu -D base
gh run download 46296929737 -R web-infra-dev/rspack -n bindings-x86_64-unknown-linux-gnu -D head
node verify.mjs
```

The control is the Linux x86-64 glibc artifact from [the push build of the merge base](https://github.com/web-infra-dev/rspack/actions/runs/46278241696/artifacts/15316989048), `f4c21b630a745c5855431c7b87fd10739e48d7e5` (parent `d5c46486f85eaadaf6c542446814e485a4023f98`). The [PR artifact](https://github.com/web-infra-dev/rspack/actions/runs/46296929737/artifacts/15323693730) is the test merge `0247279e1e9212cc3b7d7dd788d36929c2e9ad4f`, with the control as its first parent and the [reviewed commit](https://github.com/web-infra-dev/rspack/commit/77547f9a4633d799cca11db163b7f640a7582a85) as its second. The test merge and reviewed head have the same Git tree, `bd19e817a8d1fe7217f74cc1ea6c0e5fb0174474`. The SHA-256 hashes of the control and PR bindings are `9d508c4ea9b87cdc99ad6c2b5e87e1adcc9814c20ef53b6227e9e93070ccbe4f` and `91540f6642699cea4ecf97516b32e099b174dd4b37afe19110151c6287dfcab3`, respectively.
