# Expanding a watched directory by two levels loses a live file safe time

Start with an explicit context on `templates/mobile`. Modify `entry.js` twice so that its contents change while its final mtime equals its original value. Pass both changes through the real context observation method. Verify that the file's `safe_time` tracks the latest live observation. Replace the `mobile` context with its grandparent in one update and read the file timestamp table before and after scanning the new root. Repeat the same experiment with the immediate parent as a control. All paths are ordinary directories and no ignore predicate is installed.

| Implementation | Switch to immediate parent | Switch to grandparent before scan | Switch to grandparent after scan |
| --- | --- | --- | --- |
| Merge-base and current `PathManager` | live safe time retained | live safe time retained | live safe time retained |
| Previous staged state | live safe time retained | live safe time retained | live safe time retained |
| Current staged state | live safe time retained | file key absent | disk mtime plus 10 ms |

For example, the reviewed state changed `safe_time` from `1796232111749` to `1600000060133` after the grandparent scan. The file mtime was `1600000060123`. Live observation times depend on when the verifier is run. The inactive intermediate directory prevents the child from being adopted, and pruning clears its file records. Scanning the same bytes and mtime afterwards cannot reconstruct the time at which the edit was observed.

The staged probe uses its real subscription update and reads its collector twice. It passes the new scan roots returned in `SubscriptionDelta` to the existing context scanner over the same directory graph and runs deferred pruning. The fixture measures watcher timestamps. Rspack's timestamp-based validator checks safe time against snapshot start before comparing mtime; this probe stops before compiler cache validation. [Pruning branch](https://github.com/web-infra-dev/rspack/blob/92ce14578bfbc44ec2fb6b1f18d149b48f3cb815/crates/rspack_watcher/src/watcher_manager.rs#L415) · [Timestamp check](https://github.com/web-infra-dev/rspack/blob/92ce14578bfbc44ec2fb6b1f18d149b48f3cb815/crates/rspack_core/src/new_cache/snapshot/file_system_info.rs#L1052)

## Run

Run on Linux from the reproduction repository with the Rspack Rust toolchain and Node.js 22. Existing worktrees at the listed revisions can be reused.

```sh
RSPACK="$HOME/git/rspack"
export RSPACK_BASE="$RSPACK/.codex/worktrees/review-17010-base"
export RSPACK_PREVIOUS="$RSPACK/.codex/worktrees/review-17010-2484651"
export RSPACK_HEAD="$RSPACK/.codex/worktrees/review-17010-92ce145"
git -C "$RSPACK" fetch origin 92ce14578bfbc44ec2fb6b1f18d149b48f3cb815
git -C "$RSPACK" worktree add --detach "$RSPACK_BASE" d1f223786fcccf34caee742df84a9ed7e417c836
git -C "$RSPACK" worktree add --detach "$RSPACK_PREVIOUS" 2484651bfda07c734d5a508570e130b1639b575f
git -C "$RSPACK" worktree add --detach "$RSPACK_HEAD" 92ce14578bfbc44ec2fb6b1f18d149b48f3cb815
export CARGO_PROFILE_DEV_DEBUG=0 CARGO_INCREMENTAL=0
cd 118-17010-92ce145
node verify.mjs
```
