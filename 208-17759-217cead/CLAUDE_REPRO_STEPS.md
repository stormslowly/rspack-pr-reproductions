# A deleted child prevents a sibling symlink from being watched on Linux

[Rspack #17759](https://github.com/web-infra-dev/rspack/pull/17759) changes how a directory previously scanned for a single file becomes a recursive context with `follow_symlinks: true`. This example uses the public Rust `FsWatcher` with real Linux filesystem events.

1. Watch `src/entry.js` alongside an empty `src/gone` and a directory link `src/keep -> ../external` containing `index.js`.
2. Delete `gone`. An async ignored predicate pauses processing of that removal and always returns false. This keeps the old child in the snapshot while the control loop accepts a second watch request.
3. Add `src` as a context, release the pending event, check the snapshot and edit `src/keep/index.js`.

Registration should succeed, index the linked file and deliver the edit to both callbacks. On head the cached child is marked present before `sync_patterns`. Installing the missing path fails with `No path was found` for `src/gone`, so the control loop returns before the discovery scan. The surviving symlink misses the edit even after removal processing resumes.

## Reproduce

Run from this case directory with a Rspack checkout containing both commits. Tested on Linux 5.15.120.bsk.3-amd64 x86_64, Node.js v22.16.0 and rustc 1.102.0-nightly (8eb778d04 2026-11-12). The two builds use the same locked dependencies and separate target directories.

```bash
set -eu
repo="$HOME/git/rspack"
trees="$repo/.codex/worktrees"
base=f17aa8a52d0085251bd699920b569830e2d2be74
head=217cead2eab3b4cecea021d183f463e1980cc6f7
work=$(mktemp -d "$HOME/repro-208.XXXXXXXX")
export TMPDIR="$work" CARGO_PROFILE_DEV_DEBUG=0
git -C "$repo" worktree add --detach "$trees/$(basename "$work")-base" "$base"
git -C "$repo" worktree add --detach "$trees/$(basename "$work")-head" "$head"
for rev in base head; do
  tree="$trees/$(basename "$work")-$rev"
  mkdir -p "$tree/crates/rspack_watcher_testing/examples"
  cp stale_child.rs "$tree/crates/rspack_watcher_testing/examples/"
  export CARGO_TARGET_DIR="$work/$rev-target"
  (cd "$tree" && cargo build --locked -p rspack_watcher_testing --example stale_child -j12)
  cp "$CARGO_TARGET_DIR/debug/examples/stale_child" "$work/$rev-stale_child"
done
node verify.mjs "$work/base-stale_child" "$work/head-stale_child"
```

## Observed

The verifier checks for this regression on the exact pair of revisions above.

```text
base error=false indexed=true raw=true aggregate=true
head error=true indexed=false raw=false aggregate=false
```
