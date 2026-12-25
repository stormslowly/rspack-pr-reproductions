# A second nested subscription survives unwatch and loses edits after rewatch

[Rspack #17832](https://github.com/web-infra-dev/rspack/pull/17832) on Linux x86_64 (5.15.120.bsk.3-amd64), Node.js v22.16.0, rustc 1.102.0-nightly (8eb778d04 2026-11-12). The example builds the real Rust watcher from each checkout in a separate Cargo target directory.

## Rerun

From this directory with both commits available in the Rspack repository, run the following once with fresh worktree names.

```sh
repo="$HOME/git/rspack"
base="$repo/.codex/worktrees/alias-base-1c850d5"
head="$repo/.codex/worktrees/alias-head-25ad87e"
git -C "$repo" worktree add --detach "$base" 1c850d5af338b963cb3a8fcec53093f207f4920d
git -C "$repo" worktree add --detach "$head" 25ad87e8f28700a4710919f78d4ce69c8ecf2af3
node verify.mjs "$base" "$head"
```

## Trigger

1. With `follow_symlinks` enabled, watch `ctx` and its ordinary child together. The child precedes a sibling directory symlink in the directory listing. The link points to `shared`, which contains `old.js`.
2. Remove both subscriptions without closing the watcher. Replace the symlink with a real directory containing `new.js`.
3. Watch just `ctx`. Check the snapshot, edit the new file, and separately edit the former target. The control skips the explicit child subscription in step 1.

## Expected and observed

Every run should release all directories and report the new file only. Each pair below records whether the logical file callback and the parent aggregate arrived, respectively.

```text
1c850d5 parent remaining=0 old=false new=true edit=true/true former=false/false
1c850d5 both   remaining=0 old=false new=true edit=true/true former=false/false
25ad87e parent remaining=0 old=false new=true edit=true/true former=false/false
25ad87e both   remaining=1 old=true new=false edit=false/false former=true/true
```

Attaching the explicit child calls [scope reconciliation](https://github.com/web-infra-dev/rspack/blob/25ad87e8f28700a4710919f78d4ce69c8ecf2af3/crates/rspack_watcher/src/graph/symlink_scope.rs#L428-L449) before the scan finishes applying its effects. Reconciliation promotes the sibling link. Its queued attach still runs, [overwriting the only stored subscription ID](https://github.com/web-infra-dev/rspack/blob/25ad87e8f28700a4710919f78d4ce69c8ecf2af3/crates/rspack_watcher/src/graph/engine_effects.rs#L530-L554). Removing both contexts leaves the earlier subscription alive. Rewatching reuses its stale directory node.
