# Moving a package leaves its old templates in an emitted manifest

A loader registers three context dependencies: the template root `src`, the package `src/packages/docs`, and its views directory spelled `src//packages/docs/views`. Concatenating a directory option ending in a separator with a suffix starting in one can produce this valid path on Linux. The test also runs the PR with the ordinary single-separator spelling.

A plugin caches a package's template listing. It scans again when the watch compiler reports the package or views directory, reports a null context timestamp, or supplies a safe time at or after the previous scan. Every build writes the current listing into the real `templates.json` asset.

1. Build the project and edit its entry once to warm the template cache. The manifest contains `theme.txt`.
2. Move the package intact to a sibling outside `src`. All subscriptions remain registered. Wait for the resulting rebuild and verify on disk that the original views directory no longer exists.
3. Read the emitted manifest, edit the entry again, and read the next build's manifest.

| Implementation | Context timestamp for views after the move | Package or views reported directly | Manifest after the move | Manifest after the independent edit |
| --- | --- | --- | --- | --- |
| Merge base, doubled separator | `null` | No | `[]` | `[]` |
| PR, doubled separator | Non-null entry | No | `["theme.txt"]` | `["theme.txt"]` |
| PR, single separator | `null` | No | `[]` | `[]` |
| Watchpack 2.6.4, doubled separator | Non-null entry | Yes, `src/packages/docs` | `[]` | `[]` |

All four implementations report the outer `src` context on the move. The PR loses the native invalidation signal for the nested context when the logical spelling differs from the filesystem event. Watchpack keeps a timestamp entry but reports the package directly, so the same plugin refreshes its listing. Two complete four-way runs produced the table above. The CI merge's first parent and the previous PR revision `ae6142f` also produced empty manifests. A separate run with `src/./packages/docs/views` reproduced the stale manifest on the PR.

The old native implementation checked a directory component prefix for each registered context. The replacement traverses a parent-to-children index with exact interned keys. On Unix these keys compare raw bytes. The registration key contains `src//packages/docs`, while the removal starts at `src/packages/docs`. The index lookup misses the still-registered child, so the snapshot omits its transition to `null`. [Index lookup](https://github.com/web-infra-dev/rspack/blob/52e5461521490522fdedaa2c05326c75316da77f/crates/rspack_watcher/src/paths/entries.rs#L280-L288) · [Unix path equality](https://github.com/web-infra-dev/rspack/blob/52e5461521490522fdedaa2c05326c75316da77f/crates/rspack_paths/src/lib.rs#L131-L143) · [Previous prefix check](https://github.com/web-infra-dev/rspack/blob/ae6142f2265fb51828d8d4b941182d8357fcfd69/crates/rspack_watcher/src/paths.rs#L269-L275)

## Repeat

Use Linux x86-64 with glibc, Node.js 22 and a built Rspack JS core from the reviewed checkout. The verifier selects a real native binding per process and the bundled Watchpack 2.6.4 backend for the third-party control. It creates fresh project and template directories for each run.

```sh
gh run download 45994103736 -R web-infra-dev/rspack -n bindings-x86_64-unknown-linux-gnu -D base
gh run download 46265096658 -R web-infra-dev/rspack -n bindings-x86_64-unknown-linux-gnu -D head
RSPACK_CORE=/absolute/path/to/rspack/packages/rspack/dist/index.js node verify.mjs base/rspack.linux-x64-gnu.node head/rspack.linux-x64-gnu.node
```

The control build is merge base `15ba844c2da0d8ff0ebbcd0e54fe929b06ab3de2`. The candidate is CI test merge `d2d85d9836f16b22432c7ae2a158fac0396cde0b`, whose parents are `d5c46486f85eaadaf6c542446814e485a4023f98` and reviewed head `52e5461521490522fdedaa2c05326c75316da77f`. The watcher sources match the PR head, and the watch-related JS wrapper sources are identical between the two revisions. The comparison used Node.js 22.22.3. [Control build](https://github.com/web-infra-dev/rspack/actions/runs/45994103736/job/140489248131) · [Candidate build](https://github.com/web-infra-dev/rspack/actions/runs/46265096658/job/141353362487)
