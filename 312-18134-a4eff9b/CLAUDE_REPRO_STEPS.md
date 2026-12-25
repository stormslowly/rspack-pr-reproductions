# Unlinking a directory symlink misses the second logical path

Watch both `parent/ctx` and `alias/ctx` as contexts, with `alias -> parent` and `parent/ctx -> old`. Unlink `parent/ctx` and leave `old` intact. Both paths should be reported deleted and export null timestamps before anything else changes.

| Observation | Merge base | PR head |
| --- | --- | --- |
| Raw removals and aggregate deletions | Both paths | Only parent/ctx |
| alias/ctx after unlink | Null | Still present with its previous safe time |
| Write old/former.js | Silent | Delayed removal and aggregate deletion of alias/ctx |

Watching only the alias works on both revisions. After recreating the directory, both versions deliver edits under the restored path. Unwatch clears both indices.

[The synchronous sweep](https://github.com/web-infra-dev/rspack/blob/a4eff9b9e4ef87a3e9924b1cebe889c2a73f1372/crates/rspack_watcher/src/graph/dir_lifecycle.rs#L88-L109) uses the native path for every parent. The alias parent tracks its child under a different key. Skipping its stat because it only has a parent guard leaves that child attached to the old target.

## Run on Linux

Tested on Linux x86_64 5.15.120, Node.js 22.22.3, rustc 1.102.0-nightly (8eb778d04, nightly-2026-11-13) and notify 9.0.0. The example uses the public Rust FsWatcher with native filesystem events, follow_symlinks disabled, no ignore filter and a 50 ms aggregation window. It measures callbacks and time entries directly. It does not run a JS compilation.

From this case directory, run the following with both revisions in the Rspack clone. Reuse the worktrees if already created. The driver builds the same temporary example separately in each tree, removes its source and asserts the observed regression.

```sh
repo="$HOME/git/rspack"
base="$repo/.codex/worktrees/review18134-base"
head="$repo/.codex/worktrees/review18134-head"
git -C "$repo" worktree add --detach "$base" cec0a758bc22413325d421a08fc24073d596011d
git -C "$repo" worktree add --detach "$head" a4eff9b9e4ef87a3e9924b1cebe889c2a73f1372
node verify.mjs "$base" "$head"
```
