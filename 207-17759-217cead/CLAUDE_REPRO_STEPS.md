# An unchanged directory symlink triggers a rebuild on context registration

[Rspack #17759](https://github.com/web-infra-dev/rspack/pull/17759) changes how a directory previously scanned for a single file becomes a recursive context with `follow_symlinks: true`. This example uses the public Rust `FsWatcher` with real Linux filesystem events.

1. Create `src/entry.js` and `src/lib -> ../external` with a file in the target directory.
2. Wait 2.3 seconds, longer than the maximum timestamp tolerance. Watch only the entry file.
3. Add the `src` context with the current start time. Nothing on disk has changed.

Both versions should index `src/lib/index.js` without reporting any changes. The non-recursive scan originally saw the link as a file. The new incremental rescan sees it as a newly discovered directory and bypasses the start-time check in `apply_scan_directory`. On head this sends a raw change for the link and marks its parent changed in the aggregate callback.

## Reproduce

Run from this case directory with a Rspack checkout containing both commits. Tested on Linux 5.15.120.bsk.3-amd64 x86_64, Node.js v22.16.0 and rustc 1.102.0-nightly (8eb778d04 2026-11-12). The two builds use the same locked dependencies and separate target directories.

```bash
set -eu
repo="$HOME/git/rspack"
trees="$repo/.codex/worktrees"
base=f17aa8a52d0085251bd699920b569830e2d2be74
head=217cead2eab3b4cecea021d183f463e1980cc6f7
work=$(mktemp -d "$HOME/repro-207.XXXXXXXX")
export TMPDIR="$work" CARGO_PROFILE_DEV_DEBUG=0
git -C "$repo" worktree add --detach "$trees/$(basename "$work")-base" "$base"
git -C "$repo" worktree add --detach "$trees/$(basename "$work")-head" "$head"
for rev in base head; do
  tree="$trees/$(basename "$work")-$rev"
  mkdir -p "$tree/crates/rspack_watcher_testing/examples"
  cp unchanged_link.rs "$tree/crates/rspack_watcher_testing/examples/"
  export CARGO_TARGET_DIR="$work/$rev-target"
  (cd "$tree" && cargo build --locked -p rspack_watcher_testing --example unchanged_link -j12)
  cp "$CARGO_TARGET_DIR/debug/examples/unchanged_link" "$work/$rev-unchanged_link"
done
node verify.mjs "$work/base-unchanged_link" "$work/head-unchanged_link"
```

## Observed

The verifier checks for this regression on the exact pair of revisions above.

```text
base indexed=true events=[]
head indexed=true events=["change:/src/lib", "changed:/src"]
```
