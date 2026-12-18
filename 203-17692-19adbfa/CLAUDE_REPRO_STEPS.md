# A directory stays unwatched after its read permission returns

[Rspack #17692](https://github.com/web-infra-dev/rspack/pull/17692) stops treating
an existing but unreadable directory as missing. On Linux, a newly created
directory without read permission also fails to acquire its own inotify watch.
When chmod restores access, the parent delivers a metadata change. The new
code has removed the directory from `absent_dws`, and the change does not count
as an appearance or replacement. Neither recovery path retries the watch.

## Trigger

1. Use the public Rust `FsWatcher` with default options to watch a missing
   context directory and a missing sibling marker.
2. Create the directory with mode 0111. Confirm that listing it fails with
   `PermissionDenied` and wait for the directory event.
3. Change permissions to 0700 and wait for the next directory event.
4. Write `generated/entry.js` and the sibling marker. Wait for the marker
   and allow one additional second for late events. Check both the raw
   change callback and `collect_time_info_entries()` for the child file.

Both builds should report the child and its timestamp. The sibling marker
confirms the watcher is still delivering events. No second call to
`watch()` occurs during the comparison.

## Run on Linux as a non-root user

Tested on Linux x86_64 with Node.js 22.16.0 and rustc 1.102.0-nightly
(8eb778d04 2026-11-12). Both builds use nightly-2026-11-13 and their own
locked workspace dependencies and target directories. From this case
directory, use an Rspack checkout containing both commits and fresh paths.

```bash
set -eu
repo="$HOME/git/rspack"
trees="$repo/.codex/worktrees"
base=fe64ac857db8112482dd5a0f6491fbc4e5811bf7
head=19adbfa29153c641163b03cb643d437de3d6ed3e
work=$(mktemp -d "$HOME/rs17692.XXXXXXXX")
export TMPDIR="$work" CARGO_PROFILE_DEV_DEBUG=0
git -C "$repo" worktree add --detach "$trees/review-17692-base" "$base"
git -C "$repo" worktree add --detach "$trees/review-17692-head" "$head"
for rev in base head; do
  tree="$trees/review-17692-$rev"
  mkdir -p "$tree/crates/rspack_watcher_testing/examples"
  cp restore_access.rs "$tree/crates/rspack_watcher_testing/examples/"
  export CARGO_TARGET_DIR="$work/$rev-target"
  (cd "$tree" && cargo build --locked -p rspack_watcher_testing --example restore_access -j 12)
  cp "$CARGO_TARGET_DIR/debug/examples/restore_access" "$work/$rev"
done
node verify.mjs "$work/base" "$work/head"
```

## Observed

Three consecutive comparisons produced the same result. The verifier checks
for this regression and fails if the head starts reporting the child again.

```text
base mkdir=true chmod=true marker=true child_event=true child_timestamp=true
head mkdir=true chmod=true marker=true child_event=false child_timestamp=false
```
