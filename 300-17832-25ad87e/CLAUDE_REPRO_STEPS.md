# One atomic directory symlink retarget produces two change batches

[Rspack #17832](https://github.com/web-infra-dev/rspack/pull/17832) on Linux x86_64 (5.15.120.bsk.3-amd64), Node.js v22.16.0, rustc 1.102.0-nightly (8eb778d04 2026-11-12). The example builds the real Rust watcher from each checkout in a separate Cargo target directory.

## Rerun

From this directory with both commits available in the Rspack repository, run the following once with fresh worktree names.

```sh
repo="$HOME/git/rspack"
base="$repo/.codex/worktrees/poll-base-1c850d5"
head="$repo/.codex/worktrees/poll-head-25ad87e"
git -C "$repo" worktree add --detach "$base" 1c850d5af338b963cb3a8fcec53093f207f4920d
git -C "$repo" worktree add --detach "$head" 25ad87e8f28700a4710919f78d4ce69c8ecf2af3
node verify.mjs "$base" "$head"
```

## Trigger

Watch `ctx` with `follow_symlinks` enabled, 40 ms polling and a 30 ms aggregate timeout. The Rust `FsWatcherIgnored::Function` accepts all paths. To exercise a slow parent scan deterministically it waits 160 ms only when checking the physical destination directory. This lets the independent child poll complete first.

Rename a prepared directory symlink onto `ctx/link` once. The destination already contains `new.js`. In the control the link did not exist before the rename. In the retarget case it previously pointed at an empty directory. No files change after the rename.

## Expected and observed

The new file should be reported once and the watched context should receive one aggregate. The base does not descend into nested directory symlinks, so the creation case on the reviewed commit is the positive control.

```text
1c850d5 create   raw=0 batches=1 snapshot=false
1c850d5 retarget raw=0 batches=0 snapshot=false
25ad87e create   raw=1 batches=1 snapshot=true
25ad87e retarget raw=2 batches=2 snapshot=true
```

The example checks the order on head as well. First the old [logical child watch](https://github.com/web-infra-dev/rspack/blob/25ad87e8f28700a4710919f78d4ce69c8ecf2af3/crates/rspack_watcher/src/graph/engine_effects.rs#L530-L542) sees the new directory through the same path and emits `ctx/link/new.js`, followed by an aggregate for `ctx`. The parent then finishes checking the changed target and [attaches it as newly appeared](https://github.com/web-infra-dev/rspack/blob/25ad87e8f28700a4710919f78d4ce69c8ecf2af3/crates/rspack_watcher/src/graph/dir_snapshot.rs#L258-L271). That emits `ctx/link`, `ctx/link/new.js` and a second aggregate for `ctx`. Both head snapshots contain the right file.
