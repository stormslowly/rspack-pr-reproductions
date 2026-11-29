# A context-only template stops rebuilding after switching between a file and a directory

The fixture runs a real Rspack compiler in native watch mode. A plugin declares `templates/` as a context dependency and emits the contents of `templates/item` to `dist/view.txt`. The verifier checks the compiler's dependency sets to confirm that the item is covered only by the directory. The watch ignore predicate accepts every event.

1. Start with `item` as a file and wait for the asset containing `v1`.
2. Replace the file with a directory and wait for the directory build.
3. Replace the directory with a regular file containing `v2`. Change an independent entry to establish the same up-to-date output on both bindings.
4. Write `v3` to the template. The verifier waits until the native ignore predicate sees that path, checks the output after 1.5 seconds, then edits the independent entry again.

| Observation | Merge base | PR |
| --- | --- | --- |
| Template edit causes an automatic build | Yes | No |
| Emitted asset after template edit | `v3` | `v2` |
| Emitted asset after the subsequent independent entry edit | `v3` | `v3` |

The watcher processes each replacement after the new object is already present. Once it has marked the item as a directory, the new early return prevents the context from recording the observed regular file. The same return also filters subsequent content writes before the parent context gets a change notification. A direct native-binding comparison on the CI merge's first parent delivered the regular-file event and notified the parent. [Directory check](https://github.com/web-infra-dev/rspack/blob/82c616bfcf418ce4ba680b5f9bf191adf1b52721/crates/rspack_watcher/src/paths/time_info.rs#L96-L104) · [Context update](https://github.com/web-infra-dev/rspack/blob/82c616bfcf418ce4ba680b5f9bf191adf1b52721/crates/rspack_watcher/src/paths/entries.rs#L75-L85)

## Repeat

Use the same built JavaScript `@rspack/core` package for both runs. Set `RSPACK_CORE` to an absolute path to `packages/rspack/dist/index.js` in a configured Rspack checkout whose JS matches the control. The watcher wrapper has no JS changes in this PR. The verifier starts a new Node.js process with the specified native binding for each run.

```sh
gh run download 45994103736 -R web-infra-dev/rspack -n bindings-x86_64-unknown-linux-gnu -D base
gh run download 46231781364 -R web-infra-dev/rspack -n bindings-x86_64-unknown-linux-gnu -D head
RSPACK_CORE="$repo/packages/rspack/dist/index.js" node verify.mjs base/rspack.linux-x64-gnu.node head/rspack.linux-x64-gnu.node
```

The Linux x86-64/glibc comparison used Node.js 22.22.3. The [control binding](https://github.com/web-infra-dev/rspack/actions/runs/45994103736/job/140489248131) is the merge base `15ba844c2da0d8ff0ebbcd0e54fe929b06ab3de2`. The reviewed PR head is `82c616bfcf418ce4ba680b5f9bf191adf1b52721`. The [candidate binding](https://github.com/web-infra-dev/rspack/actions/runs/46231781364/job/141249071656) is CI test merge `48ae11c9a5c08fb586da19bc7ce8d41b7c24588d`, whose parents are `183f0bcfc24635d9474999bf3eae2a919578daca` and the reviewed head. The watcher and its Node binding wrapper match the reviewed head.
