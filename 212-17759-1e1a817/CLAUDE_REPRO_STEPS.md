# An ignored sibling still triggers callbacks through a replacement symlink

[Rspack #17759](https://github.com/web-infra-dev/rspack/pull/17759) changes how a directory previously scanned for a single file becomes a recursive context with `follow_symlinks: true`. This example uses the public Rust `FsWatcher` with real Linux filesystem events.

1. Watch `src/entry.js` next to a real `src/alias` directory. The ignored predicate excludes `src/ignored` and everything below it.
2. Replace `alias` with a symlink to `ignored`. Pause processing of the removal using the async predicate while registering `src` as a context, then release it.
3. Drain the registration callbacks. Check the snapshot, edit `src/ignored/index.js` and write a separate marker outside the context.

The context scanner [treats a symlink into its own directory as an entry](https://github.com/web-infra-dev/rspack/blob/1e1a817b40b52a61204f64074b578c188007d478/crates/rspack_watcher_testing/tests/scan/context_snapshot.rs#L119-L137). The edit should trigger no callback for the alias or the context. Both snapshots exclude the file and both builds deliver the marker. On head the eager metadata check follows the replacement link, and the early directory watch remains active even after the parent scan classifies the link as a file. Editing the ignored file produces a raw change for `src/alias/index.js` and an aggregated change for `src`.

## Reproduce

Run from this case directory with a Rspack checkout containing both commits. Tested on Linux 5.15.120.bsk.3-amd64 x86_64, Node.js v22.16.0 and rustc 1.102.0-nightly (8eb778d04 2026-11-12). The two builds use the same locked dependencies and separate target directories.

```bash
set -eu
repo="$HOME/git/rspack"
trees="$repo/.codex/worktrees"
base=f17aa8a52d0085251bd699920b569830e2d2be74
head=1e1a817b40b52a61204f64074b578c188007d478
work=$(mktemp -d "$HOME/repro-212.XXXXXXXX")
export TMPDIR="$work" CARGO_PROFILE_DEV_DEBUG=0
git -C "$repo" worktree add --detach "$trees/$(basename "$work")-base" "$base"
git -C "$repo" worktree add --detach "$trees/$(basename "$work")-head" "$head"
for rev in base head; do
  tree="$trees/$(basename "$work")-$rev"
  mkdir -p "$tree/crates/rspack_watcher_testing/examples"
  cp sibling_link.rs "$tree/crates/rspack_watcher_testing/examples/"
  export CARGO_TARGET_DIR="$work/$rev-target"
  (cd "$tree" && cargo build --locked -p rspack_watcher_testing --example sibling_link -j12)
  cp "$CARGO_TARGET_DIR/debug/examples/sibling_link" "$work/$rev-sibling_link"
done
node verify.mjs "$work/base-sibling_link" "$work/head-sibling_link"
```

## Observed

The verifier checks for this regression on the exact pair of revisions above.

```text
base marker=true indexed=false alias_change=false aggregate=false
head marker=true indexed=false alias_change=true aggregate=true
```
