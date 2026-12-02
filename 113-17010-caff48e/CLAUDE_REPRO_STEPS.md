# A removed optional directory is reported as present after registration confirms its absence

Register an existing optional directory as a missing dependency. Wait for the real watcher scan to observe it as a directory. Delete it and use an asynchronous `ignored` callback to hold its native notification. Before the notification is processed, add the same path as an explicit context. This registration checks the filesystem and stores `exists_on_disk = false`. Read both timestamp tables while the notification is still held.

| Collector | File table, same path | Directory table |
| --- | --- | --- |
| Merge-base public path | `null` | `null` |
| Previous staged state | key absent | `null` |
| Current public path | `null` | `null` |
| Current staged state | existence-only | `null` |

The staged update uses the real directory record from the initial native scan. Its collector emits that old existence observation and then suppresses the newer absence for the same spelling. The verifier checks the actual path on disk, the manager’s absence flag, and the last row for the path in each table. The public collector has a final null row, which the binding and JS adapter expose as `null`. The prior staged revision omitted the file key; reporting an existing path is new in the reviewed commit. [Reviewed collector](https://github.com/web-infra-dev/rspack/blob/caff48eb0cc3dfeb07f920ecd8a92105c150ae35/crates/rspack_watcher/src/subscriptions.rs#L453)

## Run

In a clone of the reproduction repository, use three Rspack worktrees and the repository's nightly Rust toolchain. Existing worktrees at the specified commits can be reused. Verified twice on Linux x86-64 with Node.js 22.

```sh
RSPACK="$HOME/git/rspack"
export RSPACK_BASE="$RSPACK/.codex/worktrees/review-17010-base"
export RSPACK_PREVIOUS="$RSPACK/.codex/worktrees/review-17010-5727c9d"
export RSPACK_HEAD="$RSPACK/.codex/worktrees/review-17010-caff48e"
git -C "$RSPACK" fetch origin caff48eb0cc3dfeb07f920ecd8a92105c150ae35
git -C "$RSPACK" worktree add --detach "$RSPACK_BASE" d1f223786fcccf34caee742df84a9ed7e417c836
git -C "$RSPACK" worktree add --detach "$RSPACK_PREVIOUS" 5727c9d74ee35dc885a0ab75ba01f1f0537cbdd4
git -C "$RSPACK" worktree add --detach "$RSPACK_HEAD" caff48eb0cc3dfeb07f920ecd8a92105c150ae35
export CARGO_PROFILE_DEV_DEBUG=0 CARGO_INCREMENTAL=0
cd 113-17010-caff48e
node verify.mjs
```
