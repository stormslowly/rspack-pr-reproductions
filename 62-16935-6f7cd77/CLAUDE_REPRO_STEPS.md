# A moved-away context leaves deleted descendants in the surviving parent's snapshot

Watch `templates` and its nested context `templates/parts` with `followSymlinks: false`. The initial scan records `parts/nested/theme.txt` with timestamp `1600000000000`. The file and its immediate parent are discovered solely through the context scans.

1. Move `parts` out of `templates` and immediately withdraw the extra `parts` subscription, keeping `templates` watched.
2. Wait for the parent change and a separate registered-file edit. Read both timestamp tables.
3. Create an empty `templates/parts`, wait for another parent notification, verify the directory is empty, and read both tables again.

| Observation | Merge base | PR | Watchpack 2.6.4 |
| --- | --- | --- | --- |
| Change reported for the surviving parent | Yes | Yes | Yes |
| File timestamp for the old `theme.txt` after the move | No entry | `1600000000000` | No entry |
| Old `nested` directory in directory timestamps | Absent | Present | Absent |
| Old file and subdirectory after an empty replacement | Absent | Both still listed | Absent |

The native ignore predicate accepts every path. It can hold the real, queued inotify event until the watch owner has finished withdrawing the inner context. A second, unrelated context supplies an observable FIFO completion marker. The same discrepancy was also observed without the wait in the native event predicate. Watchpack applies its full subscription sets synchronously, in the same JavaScript turn as the move. All three runs check the actual filesystem and their respective public timestamp tables.

The PR detaches the directory from its parent on a failed metadata lookup during withdrawal. Later, with no subscriptions inside the old subtree, `may_contain_records` returns false for the queued removal. That prevents the subtree cleanup. Existing entries in the per-directory state are still exported for paths that no longer exist. [Detachment](https://github.com/web-infra-dev/rspack/blob/6f7cd775b0df775c8dfe13a241fd199ed90fe905/crates/rspack_watcher/src/paths/entries.rs#L95-L100) · [Sweep condition](https://github.com/web-infra-dev/rspack/blob/6f7cd775b0df775c8dfe13a241fd199ed90fe905/crates/rspack_watcher/src/trigger.rs#L294-L299) · [Watchpack directory removal](https://github.com/webpack/watchpack/blob/v2.6.4/lib/DirectoryWatcher.js#L349-L364)

## Repeat

Run from this case directory on Linux x86-64 with glibc and Node.js 22. The verifier starts a fresh process and creates a real temporary tree for each implementation.

```sh
npm install --no-save --package-lock=false --ignore-scripts watchpack@2.6.4
gh run download 45994103736 -R web-infra-dev/rspack -n bindings-x86_64-unknown-linux-gnu -D base
gh run download 46245663616 -R web-infra-dev/rspack -n bindings-x86_64-unknown-linux-gnu -D head
node verify.mjs base/rspack.linux-x64-gnu.node head/rspack.linux-x64-gnu.node
```

The [control build](https://github.com/web-infra-dev/rspack/actions/runs/45994103736/job/140489248131) is the merge base `15ba844c2da0d8ff0ebbcd0e54fe929b06ab3de2`. The [candidate build](https://github.com/web-infra-dev/rspack/actions/runs/46245663616/job/141292235485) is CI test merge `e7745273c1c82baa92a4e3280bfcb9088e3f44a1`, whose parents are `d5c46486f85eaadaf6c542446814e485a4023f98` and reviewed head `6f7cd775b0df775c8dfe13a241fd199ed90fe905`. The watcher sources in this test merge match the reviewed head. The first-parent binding and the preceding PR revision `7fc75753e24df442ac4268381ced7cd05bc4ba88` also cleared the old descendants after the move on the same Linux host. The run used Node.js 22.22.3.
