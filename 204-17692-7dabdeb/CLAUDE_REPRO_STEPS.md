# A superseded recovery scan reports a restored file as removed

[Rspack #17692](https://github.com/web-infra-dev/rspack/pull/17692) applies
a directory listing even when another subscription requested a rescan
while the async ignore predicate was waiting. The first pass records
a removal, and the second pass finds the file. Recovery deduplicates
immediate events by path, keeping the first kind. The aggregate and
timestamp table reflect the final file.

The example uses the public Rust `FsWatcher`, Linux inotify, and a predicate
that accepts every path. There are no injected events. It keeps the original
file subscription throughout, unlike cases 127 and 128.

1. Watch an existing `generated/entry.js` with an aged timestamp.
2. Move its directory aside and replace it with one containing a marker and
   `other.js`. The predicate lets the replacement finish before classifying
   the directory notification.
3. Pause the marker's predicate after the recovery scan reads the directory.
4. Write the new `entry.js` and subscribe to `other.js` before releasing
   the predicate. The sibling subscription requests a rescan.
5. Compare immediate events through the first aggregate for `entry.js`,
   check its new contents and look up its timestamp.

## Run on Linux

Tested on x86_64 Linux with Node 22.16.0 and Rust 1.102.0-nightly
(8eb778d04 2026-11-12). Use a local filesystem with inotify. Run from this
case directory with a Rspack checkout containing both revisions and fresh
worktree paths. Both examples use the same pinned toolchain and build options.

```bash
set -eu
repo="$HOME/git/rspack"
trees="$repo/.codex/worktrees"
base=fe64ac857db8112482dd5a0f6491fbc4e5811bf7
head=7dabdeb2ca8df05ae1b2b3a1fcb70f487450f3b3
work=$(mktemp -d "$HOME/rescan17692.XXXXXXXX")
export TMPDIR="$work" CARGO_PROFILE_DEV_DEBUG=0
git -C "$repo" worktree add --detach "$trees/rescan-17692-base" "$base"
git -C "$repo" worktree add --detach "$trees/rescan-17692-head" "$head"
for rev in base head; do
  tree="$trees/rescan-17692-$rev"
  mkdir -p "$tree/crates/rspack_watcher_testing/examples"
  cp rescan.rs "$tree/crates/rspack_watcher_testing/examples/"
  export CARGO_TARGET_DIR="$work/$rev-target"
  (cd "$tree" && cargo build --locked -p rspack_watcher_testing --example rescan -j 12)
  cp "$CARGO_TARGET_DIR/debug/examples/rescan" "$work/$rev"
done
node verify.mjs "$work/base" "$work/head"
```

## Results

Expected one immediate change for the restored file, consistent with the
aggregate and the merge base. Five consecutive comparisons returned the
following results. The verifier asserts this regression signature.

```text
base entry.js raw=["change"] aggregate=changed present=true timestamp=true
head entry.js raw=["remove"] aggregate=changed present=true timestamp=true
```
