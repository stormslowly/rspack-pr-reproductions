# A failed directory lookup marks a distinct existing file path as missing

Watch `optional` as a missing dependency. Wait for the initial native scan to find an existing directory there. Remove the directory and hold the native notification in an `ignored` callback that eventually accepts the path. Create a regular file at `optional`, then register `optional/` as an explicit directory context. At snapshot time the bare name is a real file and the spelling with the trailing slash cannot resolve as a directory.

| Snapshot implementation | File table for `optional` | Directory table for `optional/` |
| --- | --- | --- |
| Merge-base public path | existence-only | `null` |
| Previous staged state | existence-only | `null` |
| Current public path | existence-only | `null` |
| Current staged state | `null` | `null` |

The staged path uses the live scanner’s recorded directory observation and the real `SubscriptionState` registration API. It finds the directory summary by normalized path even though it will emit a different logical key. Its absent-directory branch emits `null` for the bare name without establishing that the file is absent. The probe is limited to the period before native event processing catches up. [Snapshot branch](https://github.com/web-infra-dev/rspack/blob/38e0282f015321a69fa0c20f63d2b9ed530365e1/crates/rspack_watcher/src/subscriptions.rs#L454)

## Run

From the reproduction repository, use three dedicated Rspack worktrees with the repository’s Rust toolchain. Existing worktrees at the specified commits can be reused.

```sh
RSPACK="$HOME/git/rspack"
export RSPACK_BASE="$RSPACK/.codex/worktrees/review-17010-base"
export RSPACK_PREVIOUS="$RSPACK/.codex/worktrees/review-17010-caff48e"
export RSPACK_HEAD="$RSPACK/.codex/worktrees/review-17010-38e0282"
git -C "$RSPACK" fetch origin 38e0282f015321a69fa0c20f63d2b9ed530365e1
git -C "$RSPACK" worktree add --detach "$RSPACK_BASE" d1f223786fcccf34caee742df84a9ed7e417c836
git -C "$RSPACK" worktree add --detach "$RSPACK_PREVIOUS" caff48eb0cc3dfeb07f920ecd8a92105c150ae35
git -C "$RSPACK" worktree add --detach "$RSPACK_HEAD" 38e0282f015321a69fa0c20f63d2b9ed530365e1
export CARGO_PROFILE_DEV_DEBUG=0 CARGO_INCREMENTAL=0
cd 115-17010-38e0282
node verify.mjs
```
