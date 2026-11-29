# A rebuild reports a newly watched configuration file as changed but omits its timestamp

A plugin starts watching 1,800 configuration files after an entry edit. Its first build already watches another file in the same directory, so the Linux watcher can observe real filesystem edits there during re-registration. A JavaScript `ignored` predicate accepts every path and records progress. Once several new paths have passed the predicate, the verifier atomically replaces the first accepted configuration file with edited contents and a fixed mtime.

The verifier waits until `watching.watcher.getInfo().changes` includes the replacement and then calls the public `watching.invalidate()` while the batch is still being registered. The next build records both `compiler.modifiedFiles` and `compiler.fileTimestamps` for that same path in its emitted asset.

| Value in the rebuilt asset | Merge base | PR |
| --- | --- | --- |
| File in `compiler.modifiedFiles` | true | true |
| Key in `compiler.fileTimestamps` | true | false |
| Timestamp | `1700000000000` | No key |
| File mtime on disk | `1700000000000` | `1700000000000` |

On Linux x86-64 with Node.js 22.22.3, this reproduced in four fresh compiler processes. There were 191 and 190 evaluated configuration paths when the base was invalidated, and 202 and 238 on the PR, out of 1,800. The predicate observes progress only. The edit is a real filesystem rename and the incremental build runs through the compiler's normal watch API.

The [path tracker accepts each file as soon as its individual ignore check finishes](https://github.com/web-infra-dev/rspack/blob/77547f9a4633d799cca11db163b7f640a7582a85/crates/rspack_watcher/src/paths/update.rs#L46-L66). [Directory subscriptions are installed after the whole batch returns](https://github.com/web-infra-dev/rspack/blob/77547f9a4633d799cca11db163b7f640a7582a85/crates/rspack_watcher/src/paths.rs#L314-L318). During that interval an accepted file can have a delivered change and a recorded mtime, but the [new snapshot](https://github.com/web-infra-dev/rspack/blob/77547f9a4633d799cca11db163b7f640a7582a85/crates/rspack_watcher/src/directory_watcher.rs#L288-L309) only exports explicit files from installed subscriptions. This case has no context dependency covering the file.

## Run on Linux

Run these commands in this case directory. Both processes use the same JavaScript compiler published from the merge base.

```sh
gh run download 46278241696 -R web-infra-dev/rspack -n bindings-x86_64-unknown-linux-gnu -D base
gh run download 46296929737 -R web-infra-dev/rspack -n bindings-x86_64-unknown-linux-gnu -D head
npm pack @rspack-canary/core@2.3.5-canary-f4c21b63-20261129172709 --ignore-scripts --registry=https://registry.npmjs.org
tar -xzf rspack-canary-core-2.3.5-canary-f4c21b63-20261129172709.tgz
node verify.mjs
```

The control is the Linux x86-64 glibc artifact from [the push build of the merge base](https://github.com/web-infra-dev/rspack/actions/runs/46278241696/artifacts/15316989048), `f4c21b630a745c5855431c7b87fd10739e48d7e5` (parent `d5c46486f85eaadaf6c542446814e485a4023f98`). The [PR artifact](https://github.com/web-infra-dev/rspack/actions/runs/46296929737/artifacts/15323693730) is the test merge `0247279e1e9212cc3b7d7dd788d36929c2e9ad4f`, with the control as its first parent and the [reviewed commit](https://github.com/web-infra-dev/rspack/commit/77547f9a4633d799cca11db163b7f640a7582a85) as its second. The test merge and reviewed head have the same Git tree, `bd19e817a8d1fe7217f74cc1ea6c0e5fb0174474`. The SHA-256 hashes of the control and PR bindings are `9d508c4ea9b87cdc99ad6c2b5e87e1adcc9814c20ef53b6227e9e93070ccbe4f` and `91540f6642699cea4ecf97516b32e099b174dd4b37afe19110151c6287dfcab3`, respectively.
