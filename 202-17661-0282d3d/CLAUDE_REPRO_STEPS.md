# A Rust watcher callback deadlocks when it reads timestamps

[Rspack #17661](https://github.com/web-infra-dev/rspack/pull/17661) changes
`FsWatcher::collect_time_info_entries()` from a direct snapshot to a synchronous
round trip to the watcher thread. The Rust aggregate handler runs on that same
thread. The thread cannot service the request while the handler waits for it.

The example registers a missing file, confirms a snapshot works on the caller
thread, and creates the file on disk. Inside `EventAggregateHandler::on_event_handle`,
it upgrades a weak watcher reference and reads the timestamps. The caller
waits up to two seconds for the snapshot and another two for `close()`. The
callback must have received the expected file before either timeout counts.
This exercises the public Rust API, without the JavaScript delivery queue.

## Reproduce on Linux

Tested on Linux x86_64 with Node.js 22.16.0 and rustc 1.102.0-nightly
(8eb778d04 2026-11-12). Both builds use the workspace lockfile, the same
nightly-2026-11-13 toolchain, and separate target directories.

Run from this case directory with a local Rspack checkout containing both revisions.
Use fresh worktree paths.

```bash
set -eu
repo="$HOME/git/rspack"
trees="$repo/.codex/worktrees"
base=81ae66abcd7a4c8ccbe48576dab8b5f11246bb58
head=0282d3d7718deb609bf7f960f03f9287d5bdf5cb
git -C "$repo" fetch origin refs/pull/17661/head
work=$(mktemp -d "$HOME/rs17661.XXXXXXXX")
export TMPDIR="$work" CARGO_PROFILE_DEV_DEBUG=0
git -C "$repo" worktree add --detach "$trees/17661-base" "$base"
git -C "$repo" worktree add --detach "$trees/17661-head" "$head"
for rev in base head; do
  tree="$trees/17661-$rev"
  mkdir -p "$tree/crates/rspack_watcher_testing/examples"
  cp reentrant_snapshot.rs "$tree/crates/rspack_watcher_testing/examples/"
  export CARGO_TARGET_DIR="$work/$rev-target"
  (cd "$tree" && cargo build --locked -p rspack_watcher_testing --example reentrant_snapshot -j 12)
  cp "$CARGO_TARGET_DIR/debug/examples/reentrant_snapshot" "$work/$rev"
done
node verify.mjs "$work/base" "$work/head"
```

## Results

Both snapshots should include the watched file, and closing the watcher should
finish. Three consecutive comparisons produced the following output.

```text
base entered snapshot=returned close=returned
head entered snapshot=timeout close=timeout
```

The verifier asserts this regression signature. It fails if either callback
never runs or if the PR revision starts returning successfully.
