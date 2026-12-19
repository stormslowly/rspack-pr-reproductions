# A known child loses its parent from the symlink cycle check

[Rspack #17759](https://github.com/web-infra-dev/rspack/pull/17759) changes how a directory previously scanned for a single file becomes a recursive context with `follow_symlinks: true`. This example uses the public Rust `FsWatcher` with real Linux filesystem events.

1. Create two linked packages with `a/node_modules/b -> b` and `b/node_modules/a -> a`. Each has an `index.js`.
2. Watch only `a/index.js`, so `a/node_modules` is a known child. Drain the first registration callbacks.
3. Add `a` as a context using the same start time before fixture creation. Check the second registration callbacks and the timestamp snapshot.

Both versions correctly index the first hop, `a/node_modules/b/index.js`, and report the changed context. Traversal should stop when it reaches the original package again. The base scan descends from `a` with its canonical path in the ancestry. On head, `a/node_modules` starts as an independent root with empty ancestry. The scanner re-enters `a`, exports a timestamp for `a/node_modules/b/node_modules/a/index.js` and sends a raw change for that cyclic alias. The scan still terminates. This case only checks registration, not subsequent live edits.

## Reproduce

Run from this case directory with a Rspack checkout containing both commits. Tested on Linux 5.15.120.bsk.3-amd64 x86_64, Node.js v22.16.0 and rustc 1.102.0-nightly (8eb778d04 2026-11-12). The two builds use the same locked dependencies and separate target directories.

```bash
set -eu
repo="$HOME/git/rspack"
trees="$repo/.codex/worktrees"
base=f17aa8a52d0085251bd699920b569830e2d2be74
head=217cead2eab3b4cecea021d183f463e1980cc6f7
work=$(mktemp -d "$HOME/repro-209.XXXXXXXX")
export TMPDIR="$work" CARGO_PROFILE_DEV_DEBUG=0
git -C "$repo" worktree add --detach "$trees/$(basename "$work")-base" "$base"
git -C "$repo" worktree add --detach "$trees/$(basename "$work")-head" "$head"
for rev in base head; do
  tree="$trees/$(basename "$work")-$rev"
  mkdir -p "$tree/crates/rspack_watcher_testing/examples"
  cp link_cycle.rs "$tree/crates/rspack_watcher_testing/examples/"
  export CARGO_TARGET_DIR="$work/$rev-target"
  (cd "$tree" && cargo build --locked -p rspack_watcher_testing --example link_cycle -j12)
  cp "$CARGO_TARGET_DIR/debug/examples/link_cycle" "$work/$rev-link_cycle"
done
node verify.mjs "$work/base-link_cycle" "$work/head-link_cycle"
```

## Observed

The verifier checks for this regression on the exact pair of revisions above.

```text
base duplicate=false alias_change=false context_change=true
head duplicate=true alias_change=true context_change=true
```
