# Graph watcher registration and removal callbacks

[PR #17781](https://github.com/web-infra-dev/rspack/pull/17781) routes FsWatcher through the graph actor when graph_engine is enabled. With that feature on both sides, the merge base still uses the legacy actor. This case extends [217](../217-17781-fefc43b) to the Node binding and checks two dispatch differences from [218](../218-17780-d93a7a3) through the public watcher after the base branch changed.

## Run on Linux x86_64

Verified with Node 22.16.0 and rustc 1.102.0-nightly (8eb778d04) using the locked dependencies and two fresh Rspack worktrees. Run from this directory. The build copies the Rust example into each worktree and compiles each revision's own native binding with debug info disabled.

```bash
repo="$HOME/git/rspack"
base="$repo/.codex/worktrees/review17781-7201a4f"
head="$repo/.codex/worktrees/review17781-88012df"
git -C "$repo" worktree add --detach "$base" 7201a4f91a6a38e9d8b4e75e3ea5a920e19488f5
git -C "$repo" worktree add --detach "$head" 88012df5b00364de41d727602d2eed59e789bfad
bash build.sh "$base" "$head"
node verify.mjs "$base" "$head"
```

The verifier expects the regressions and fails when a comparison no longer reproduces. Each binding runs in a separate process. All writes and removals use the local filesystem.

## What to check

1. **Withdrawn file.** Watch old.js, pause, remove old.js and add 512 files in another directory. The same synchronous JS ignored function always returns false. It signals the first new path so the test can edit old.js during registration. It never sleeps or returns a promise. The second callbacks should receive nothing for old.js. The control matches that expectation. Head delivers two raw changes and an aggregate containing old.js, even though the final timestamp table excludes it. The Rust probe isolates the same window with a semaphore and a single new file.
2. **Cancelled scan.** Retain old.js so the parent is already watched. Add the out directory and hold its initial scan in the ignore check for gate.js. Delete out and release the check. Both versions deliver the deletion aggregate and a null directory timestamp. The Rust watch future completes on the control and remains pending for two seconds on head until close releases it. The JS binding discards that future.
3. **Ignored intermediate directory.** Watch parent and parent/skip/leaf explicitly. Ignore only the exact intermediate path parent/skip. Delete leaf. The control reports the deletion of leaf and a change to parent. Head reports only the deletion, omitting the context change and its raw callback. Both mark leaf missing. When the intermediate directory is accepted, both versions deliver both aggregate paths.
4. **Trailing slash.** Watch an absent file and register the same spelling with a trailing slash as a missing path. Both timestamp tables report the file missing. The control delivers the raw removal and aggregate removal for the file. Head delivers neither. As a control, using the exact file spelling without the slash for both subscriptions suppresses the removal on both revisions.
