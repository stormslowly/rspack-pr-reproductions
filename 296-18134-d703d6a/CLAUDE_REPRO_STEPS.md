# A late removal handler reports the replacement subtree twice

[Rspack PR #18134](https://github.com/web-infra-dev/rspack/pull/18134)

Watch only `parent/ctx` with `follow_symlinks: false`. It starts as a symlink to an empty directory. Unlink it and rename a real directory containing `sub/input.js` into place. The parent stat recovers the directory and delivers a complete batch. Allow the delayed self-removal handler for the same swap to finish without any additional filesystem changes.

The example uses native Linux events and the public Rust `FsWatcher` API. The asynchronous ignore predicate always returns false. It gates both callbacks until the swap finishes, then holds the second callback for `ctx` until after the first aggregate. This controls the order of two asynchronous operations without injecting events. The verifier runs both continuous observation and a pause, drain and watch cycle with no subscription changes.

The expected behavior is one invalidation. The first batch on both revisions contains raw remove and change for `ctx`, changes for `sub` and `input.js`, then one aggregate for `ctx`. Both snapshots contain the new file. There is no pending change before the delayed callback is released.

| After releasing the delayed callback | Merge base | PR head |
| --- | --- | --- |
| Raw changes | None | sub, input.js |
| Aggregate | None | changed ctx |
| Context safe time | Unchanged | Advances again |

The extra batch survives rearming, so it can invalidate a new watch cycle. A subsequent real edit is delivered, the former target stays quiet and both indices clear on unwatch. The probe measures Rust watcher callbacks, not JS compilation counts.

[The self-removal handler](https://github.com/web-infra-dev/rspack/blob/d703d6a8d6a4c3923cab20b2fb9cfebb826cfc73/crates/rspack_watcher/src/graph/actor.rs#L397-L413) can finish after [parent recovery](https://github.com/web-infra-dev/rspack/blob/d703d6a8d6a4c3923cab20b2fb9cfebb826cfc73/crates/rspack_watcher/src/graph/actor.rs#L579-L586). [Detaching the recovered subdirectories](https://github.com/web-infra-dev/rspack/blob/d703d6a8d6a4c3923cab20b2fb9cfebb826cfc73/crates/rspack_watcher/src/graph/engine_effects.rs#L528-L540) removes their records, so [the incremental scan treats them as newly added](https://github.com/web-infra-dev/rspack/blob/d703d6a8d6a4c3923cab20b2fb9cfebb826cfc73/crates/rspack_watcher/src/graph/dir_snapshot.rs#L133-L149).

## Run on Linux

Tested on Linux 5.15.120 x86_64, Node.js 22.16.0, rustc 1.102.0-nightly (8eb778d04, nightly-2026-11-13) and notify 9.0.0. Run from this directory with both commits available locally. The driver compiles the same temporary example in separate target directories, removes the example source, and asserts the observed differences.

```sh
repo="$HOME/git/rspack"
base="$repo/.codex/worktrees/rev18134-base-jla"
head="$repo/.codex/worktrees/rev18134-head-jla"
git -C "$repo" worktree add --detach "$base" cec0a758bc22413325d421a08fc24073d596011d
git -C "$repo" worktree add --detach "$head" d703d6a8d6a4c3923cab20b2fb9cfebb826cfc73
node verify.mjs "$base" "$head"
```
