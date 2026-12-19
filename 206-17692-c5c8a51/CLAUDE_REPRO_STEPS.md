# Early restart downgrades a queued `Initial` rescan to `Incremental`

In [Rspack #17692](https://github.com/web-infra-dev/rspack/pull/17692), `check_before_apply` (`crates/rspack_watcher/src/scan/directory.rs:106-131`) runs after `stat_accepted_entries` (and `link.apply_ignored`) and restarts whenever `dw.scan().has_scan_again()` is `true`, always reusing the previous round's `mode`. When an `Incremental` scan is in flight on a warm non-nested directory and a concurrent `watch()` promotes that directory to nested (`NestedAttachPlan::RescanSelf` -> `request_again(ScanMode::Initial)`), `check_before_apply` ignores `scan_again`'s `ScanMode::Initial` and restarts with `Incremental`, leaving an already-known subdirectory (`dir/sub`) unattached and unwatched.

## Attribution

- **Pre-existing window**: Before `stat_accepted_entries` finishes, merge base `fe64ac857db8112482dd5a0f6491fbc4e5811bf7` also restarted with `Incremental` at `check_current()` (`crates/rspack_watcher/src/scan/pipeline.rs:75`).
- **Amplified window introduced by #17692**: On `fe64ac8`, once `stat_accepted_entries` started, `finish()` respected `scan_again`'s `ScanMode::Initial` and scanned `dir/sub`. On `c5c8a51107a65e792dba6403655cb10c5f48f40f`, `check_before_apply` runs after `stat_accepted_entries` and discards the `Initial` mode across the entire stat phase (measured ~21.5 ms for 4000 files).

## Trigger

1. Create `dir` containing 4000 files (`f_0000.js`..`f_3999.js`) and `dir/sub/b.js`, plus a `stage` directory with the same layout.
2. Create a public Rust `FsWatcher` with `follow_symlinks: true` and an async `ignored` predicate that accepts every path (pausing once on `f_3999.js` during recovery so both revisions pass `filter_ignored_paths` together).
3. Watch file `dir/f_0000.js` so `dir` finishes its initial non-nested scan and records `dir/sub` in `dir.directories`.
4. Atomically replace `dir` with `stage` (`rename(dir, old)` + `rename(stage, dir)`), triggering `recover_reappeared_subtrees`'s `Incremental` scan.
5. Wait until the recovery scan hits `f_3999.js`, release the gate, sleep 3 ms (inside `stat_accepted_entries`), and call `watcher.watch` with `directories = [dir]`.
6. Write `dir/sub/after.js` and a sibling `marker`; wait for `marker` plus 500 ms settle. Check `collect_time_info_entries()` for `dir/sub/b.js` and both raw `change` events and timestamps for `dir/sub/after.js`.

## Run on Linux

Tested on `Linux 5.15.120.bsk.3-amd64 x86_64`, Node.js `v22.16.0`, and `rustc 1.97.1 (8bab26f4f 2026-07-14)`. Both builds use locked workspace dependencies, `CARGO_PROFILE_DEV_DEBUG=0`, and separate target directories.

```bash
set -eu
repo="$HOME/git/rspack"
trees="$repo/.antigravity/worktrees"
base=fe64ac857db8112482dd5a0f6491fbc4e5811bf7
head=c5c8a51107a65e792dba6403655cb10c5f48f40f
work=$(mktemp -d "$HOME/c3-17692.XXXXXXXX")
export TMPDIR="$work" CARGO_PROFILE_DEV_DEBUG=0
git -C "$repo" worktree add --detach "$trees/review-17692-base" "$base"
git -C "$repo" worktree add --detach "$trees/review-17692-head" "$head"
for rev in base head; do
  tree="$trees/review-17692-$rev"
  mkdir -p "$tree/crates/rspack_watcher_testing/examples"
  cp downgrade_initial_restart.rs "$tree/crates/rspack_watcher_testing/examples/"
  export CARGO_TARGET_DIR="$work/$rev-target"
  (cd "$tree" && cargo build --locked -p rspack_watcher_testing --example downgrade_initial_restart -j 12)
  cp "$CARGO_TARGET_DIR/debug/examples/downgrade_initial_restart" "$work/$rev"
done
node verify.mjs "$work/base" "$work/head"
```

## Expected vs Observed

Expected `dir/sub` to be scanned and watched after promoting `dir`, reporting both `dir/sub/b.js` and subsequent writes to `dir/sub/after.js`. Three consecutive runs of `node verify.mjs` on `fe64ac8` vs `c5c8a51` produced:

```text
base sub_b_ts=true sub_after_raw=true sub_after_ts=true
head sub_b_ts=false sub_after_raw=false sub_after_ts=false
```
