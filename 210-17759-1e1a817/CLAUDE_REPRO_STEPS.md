# Restoring read access recovers the snapshot but leaves the child unwatched

[Rspack #17759](https://github.com/web-infra-dev/rspack/pull/17759) changes how a directory previously scanned for a single file becomes a recursive context with `follow_symlinks: true`. This example uses the public Rust `FsWatcher` with real Linux filesystem events.

Run as a non-root Linux user. No symlinks are required.

1. Watch `src/entry.js` next to a search-only `src/generated` directory (0111) containing `before.js`. Add a separate missing marker outside the context.
2. Add `src` as a context. Confirm the child cannot be listed and that `before.js` is absent from the initial snapshot.
3. Change the child to 0700. Wait for `before.js` to appear in the snapshot, then drain recovery callbacks.
4. Create `generated/after.js` and the marker. Check the raw event, the aggregated change to `src` and the new timestamp without calling `watch()` again.

Both builds should observe the new file. The base discovers the directory in the scan, so an unsuccessful `watch_additional` leaves it eligible for a retry. On head the cached directory enters `sync_patterns` as a supplemental watch before the scan. A failed installation records `WatchState::Failed`, which `watch_additional` skips during recovery. The marker still arrives.

## Reproduce

Run from this case directory with a Rspack checkout containing both commits. Tested on Linux 5.15.120.bsk.3-amd64 x86_64, Node.js v22.16.0 and rustc 1.102.0-nightly (8eb778d04 2026-11-12). The two builds use the same locked dependencies and separate target directories.

```bash
set -eu
repo="$HOME/git/rspack"
trees="$repo/.codex/worktrees"
base=f17aa8a52d0085251bd699920b569830e2d2be74
head=1e1a817b40b52a61204f64074b578c188007d478
work=$(mktemp -d "$HOME/repro-210.XXXXXXXX")
export TMPDIR="$work" CARGO_PROFILE_DEV_DEBUG=0
git -C "$repo" worktree add --detach "$trees/$(basename "$work")-base" "$base"
git -C "$repo" worktree add --detach "$trees/$(basename "$work")-head" "$head"
for rev in base head; do
  tree="$trees/$(basename "$work")-$rev"
  mkdir -p "$tree/crates/rspack_watcher_testing/examples"
  cp retry_nested.rs "$tree/crates/rspack_watcher_testing/examples/"
  export CARGO_TARGET_DIR="$work/$rev-target"
  (cd "$tree" && cargo build --locked -p rspack_watcher_testing --example retry_nested -j12)
  cp "$CARGO_TARGET_DIR/debug/examples/retry_nested" "$work/$rev-retry_nested"
done
node verify.mjs "$work/base-retry_nested" "$work/head-retry_nested"
```

## Observed

The verifier checks for this regression on the exact pair of revisions above.

```text
base recovered=true marker=true raw=true aggregate=true timestamp=true
head recovered=true marker=true raw=false aggregate=false timestamp=false
```
