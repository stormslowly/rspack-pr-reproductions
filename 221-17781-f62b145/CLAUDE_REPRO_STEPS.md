# Watch registration failures with a retained dependency

[Rspack PR #17781](https://github.com/web-infra-dev/rspack/pull/17781) changes when callbacks are detached and when OS watches are installed. The graph_engine flag is enabled on both builds. The control still uses the legacy actor with that flag. The head uses the graph actor.

## Run on Linux x86_64

Use an unprivileged account without permission overrides. Verified with Node 22.16.0 and rustc 1.102.0-nightly (8eb778d04). Each process loads the binding built in its own worktree.

```bash
repo="$HOME/git/rspack"
base="$repo/.codex/worktrees/review17781v4-7201a4f"
head="$repo/.codex/worktrees/review17781-f62b145"
git -C "$repo" worktree add --detach "$base" 7201a4f91a6a38e9d8b4e75e3ea5a920e19488f5
git -C "$repo" worktree add --detach "$head" f62b145736a5cc8d9b39ed20ca0d1f568df76e86
bash build.sh "$base" "$head"
node verify.mjs "$base" "$head"
```

The verifier checks for the observed differences. Each scenario uses a new NativeWatcher and temporary directory. The ignored function is fixed, synchronous and always returns false. The first watch registers keep.js. The next watch retains it and adds locked/config.js. Mode 0111 lets the user read the file by name but prevents installing the directory watch. The script restores permissions on exit. The three log arrays belong to the first, second and optional third watch calls.

## Results

1. **retained** updates an active watcher without pausing it. After the second callback receives EACCES, edit keep.js. On both revisions its timestamp advances. The control delivers the raw and aggregate changes to the first handlers. Head delivers neither and keep.js stays in peekAggregated after 350 ms with a 30 ms aggregate timeout. The independent directory variant in [case 38](../38-16899-31d03a0) reproduced on these bindings as well.
2. **quiet** pauses the watcher and adds config.js plus 512 existing files. Both revisions report only EACCES to the second callback.
3. **during** uses the same batch as quiet and edits keep.js when the ignore predicate reaches the eleventh additional file. The control still sends only EACCES to the second callback. Head sends EACCES followed by raw and aggregate changes for config.js even though only keep.js was edited. The script checks that config.js is still readable with its original content.
4. **retry** records a separate behavioral difference. An empty delta after the failed update reports EACCES again on the control and emits no callback on head. This observation alone does not establish that the error must be repeated.
