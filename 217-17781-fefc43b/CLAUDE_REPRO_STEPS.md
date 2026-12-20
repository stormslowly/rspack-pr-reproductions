# Watch registration during an asynchronous ignore check

[Rspack PR #17781](https://github.com/web-infra-dev/rspack/pull/17781) switches the public Rust FsWatcher to the graph actor when graph_engine is enabled. Both builds use that feature. The merge base still routes FsWatcher through the legacy actor.

## Run on Linux

Use two fresh Rspack worktrees. The build script adds one example to each and builds it with the repository toolchain. No binding is required.

```bash
repo="$HOME/git/rspack"
base="$repo/.codex/worktrees/pr17781-06ccaa9"
head="$repo/.codex/worktrees/pr17781-fefc43b"
git -C "$repo" worktree add --detach "$base" 06ccaa9198c5279caff5c00cc4ec23f729399e41
git -C "$repo" worktree add --detach "$head" fefc43b495c2ebfa58769ef10c61b05c67785712
bash build.sh "$base" "$head"
node verify.mjs "$base" "$head"
```

Verified on Linux x86_64 5.15.120, rustc 1.102.0-nightly (8eb778d04), Node.js 22.16.0. The verifier succeeds when it observes both regressions. The probe performs real filesystem writes and records raw and aggregate callbacks. It first registers old.js, pauses, and starts a second watch. A semaphore holds the asynchronous ignore check for out/gate.js. The check always returns false.

## Withdrawing a file

The second watch removes old.js and adds out/gate.js. Write to old.js after the ignore check starts. Wait 300 ms with a 30 ms aggregate timeout before releasing the check.

The control emits no events. On head the second handler receives raw changes for old.js followed by an aggregate containing old.js before the check returns. Both watches finish and the final timestamps correctly include gate.js and exclude old.js. The second handler should never receive this withdrawn dependency.

## Deleting a directory during its first scan

The second watch keeps old.js and adds the out directory. The parent already has a watcher. Delete out while the first directory scan is filtering gate.js. Release the check after 300 ms.

Both revisions send a deletion aggregate and report a null directory timestamp. The control completes the second watch. On head the aggregate arrives before release, yet the watch future is still pending two seconds after release. Closing the watcher unblocks it. The cancelled scan should allow watch to complete without a separate close or another watch request.
