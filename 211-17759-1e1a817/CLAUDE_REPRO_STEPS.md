# A replacement between the cached child check and the parent rescan stays unwatched

[Rspack #17759](https://github.com/web-infra-dev/rspack/pull/17759) changes how a directory previously scanned for a single file becomes a recursive context with `follow_symlinks: true`. This example uses the public Rust `FsWatcher` with real Linux filesystem events.

No symlinks are required. An asynchronous ignored predicate always returns false. It controls the timing of real filesystem operations so that the same ordering can be tested on both commits.

1. Watch `src/entry.js`, caching the existing `src/generated` directory. Remove that empty directory and pause processing of its removal.
2. Register `src` as a context and a missing sibling marker in the same update. When the marker passes through the predicate, move a prepared directory containing `index.js` to `src/generated`. This restores the path after the attachment check and before the parent scan.
3. Release the removal event, allow queued events to run, check for `index.js`, then create `generated/later.js` and the marker.

The replacement should be scanned and watched, as on the merge base. On head the failed metadata check skips attachment but leaves the child in the parent’s cached directory set. The incremental scan sees an existing name, so `added || initial` is false. Even after the pending events run, the replacement and subsequent edits are missing. Both registrations succeed and the independent marker is delivered.

## Reproduce

Run from this case directory with a Rspack checkout containing both commits. Tested on Linux 5.15.120.bsk.3-amd64 x86_64, Node.js v22.16.0 and rustc 1.102.0-nightly (8eb778d04 2026-11-12). The two builds use the same locked dependencies and separate target directories.

```bash
set -eu
repo="$HOME/git/rspack"
trees="$repo/.codex/worktrees"
base=f17aa8a52d0085251bd699920b569830e2d2be74
head=1e1a817b40b52a61204f64074b578c188007d478
work=$(mktemp -d "$HOME/repro-211.XXXXXXXX")
export TMPDIR="$work" CARGO_PROFILE_DEV_DEBUG=0
git -C "$repo" worktree add --detach "$trees/$(basename "$work")-base" "$base"
git -C "$repo" worktree add --detach "$trees/$(basename "$work")-head" "$head"
for rev in base head; do
  tree="$trees/$(basename "$work")-$rev"
  mkdir -p "$tree/crates/rspack_watcher_testing/examples"
  cp replace_child.rs "$tree/crates/rspack_watcher_testing/examples/"
  export CARGO_TARGET_DIR="$work/$rev-target"
  (cd "$tree" && cargo build --locked -p rspack_watcher_testing --example replace_child -j12)
  cp "$CARGO_TARGET_DIR/debug/examples/replace_child" "$work/$rev-replace_child"
done
node verify.mjs "$work/base-replace_child" "$work/head-replace_child"
```

## Observed

The verifier checks for this regression on the exact pair of revisions above.

```text
base error=false marker=true indexed=true raw=true aggregate=true timestamp=true
head error=false marker=true indexed=false raw=false aggregate=false timestamp=false
```
