# A retained parent context loses a template after its former directory subscription is removed

A loader watches `templates` and adds `templates/mobile` as a second context dependency only while the latter is a directory. After the first compilation has collected dependencies, a generator replaces the empty directory with a regular template before watch registration. The next compilation observes the file and withdraws its directory subscription. The parent context stays registered throughout. A third build, triggered by editing only the JavaScript entry, emits a template manifest from the compiler's file timestamps.

| Observation | Merge base | PR |
| --- | --- | --- |
| Template mtime on disk | `1600000000000` | `1600000000000` |
| File timestamp after withdrawing the child context | `1600000000000` | No key |
| Manifest emitted after the subsequent entry edit | `["mobile"]` | `[]` |

The verifier ran on Linux x86-64 with Node.js 22.22.3. It compiles the project three times per process, confirms that the parent remains a context dependency and the file has no independent file subscription, and compares four fresh processes in base, PR, PR, base order. Both observations for each version matched the table.

The PR [uses the watcher's directory-existence flag when withdrawing a subscription](https://github.com/web-infra-dev/rspack/blob/77547f9a4633d799cca11db163b7f640a7582a85/crates/rspack_watcher/src/watcher_manager.rs#L312-L336). Registering a path occupied by a regular file sets that flag to false. The [absent-context cleanup](https://github.com/web-infra-dev/rspack/blob/77547f9a4633d799cca11db163b7f640a7582a85/crates/rspack_watcher/src/paths/entries.rs#L94-L114) then removes the parent's file record. The base checks whether the path exists and retains its context file record upon demotion.

## Run on Linux

Run these commands in this case directory. The JavaScript compiler is the canary published from the merge base. Both processes load the same compiler package.

```sh
gh run download 46278241696 -R web-infra-dev/rspack -n bindings-x86_64-unknown-linux-gnu -D base
gh run download 46296929737 -R web-infra-dev/rspack -n bindings-x86_64-unknown-linux-gnu -D head
npm pack @rspack-canary/core@2.3.5-canary-f4c21b63-20261129172709 --ignore-scripts --registry=https://registry.npmjs.org
tar -xzf rspack-canary-core-2.3.5-canary-f4c21b63-20261129172709.tgz
node verify.mjs
```

The control is the Linux x86-64 glibc artifact from [the push build of the merge base](https://github.com/web-infra-dev/rspack/actions/runs/46278241696/artifacts/15316989048), `f4c21b630a745c5855431c7b87fd10739e48d7e5` (parent `d5c46486f85eaadaf6c542446814e485a4023f98`). The [PR artifact](https://github.com/web-infra-dev/rspack/actions/runs/46296929737/artifacts/15323693730) is the test merge `0247279e1e9212cc3b7d7dd788d36929c2e9ad4f`, with the control as its first parent and the [reviewed commit](https://github.com/web-infra-dev/rspack/commit/77547f9a4633d799cca11db163b7f640a7582a85) as its second. The test merge and reviewed head have the same Git tree, `bd19e817a8d1fe7217f74cc1ea6c0e5fb0174474`. The SHA-256 hashes of the control and PR bindings are `9d508c4ea9b87cdc99ad6c2b5e87e1adcc9814c20ef53b6227e9e93070ccbe4f` and `91540f6642699cea4ecf97516b32e099b174dd4b37afe19110151c6287dfcab3`, respectively.
