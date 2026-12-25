# Permission recovery notifies before the existing files are scanned

[Rspack PR #18134](https://github.com/web-infra-dev/rspack/pull/18134)

Use Linux as a non-root user. Register a missing context, populate it with pre.js and set the directory mode to 0111. Deliver a folder creation to DirectoryAnalyzer. After changing the mode to 0700, deliver a permissions event and inspect the callback batches and snapshots. This follows [the existing scan_scheduler test](https://github.com/web-infra-dev/rspack/blob/4d81a7e1338f04ae31204aed98d2c2f59ba45027/crates/rspack_watcher_testing/tests/scan_scheduler.rs#L496-L567) with real directory permissions and controlled notifications.

The first recovery batch should include pre.js. In five additional runs on the merge base, it was in the first raw batch and snapshot every time. On the PR head it was absent from both on all five first batches and present on the second. A snapshot collected later can race with scan completion. The verifier checks the batch order separately. This measures Rust analyzer delivery, not the number of JS rebuilds.

[The new path](https://github.com/web-infra-dev/rspack/blob/4d81a7e1338f04ae31204aed98d2c2f59ba45027/crates/rspack_watcher/src/graph/dir_lifecycle.rs#L83-L93) passes unreadable nodes through regular directory recovery first. [Recovery clears the unreadable state and queues AddDir](https://github.com/web-infra-dev/rspack/blob/4d81a7e1338f04ae31204aed98d2c2f59ba45027/crates/rspack_watcher/src/graph/engine_effects.rs#L257-L281) before the asynchronous scan has supplied any entries. The previous unreadable recovery path waited for the scan to report the context and files.

## Reproduce

Tested with Linux 5.15.120 x86_64, Node.js 22.16.0, rustc 1.102.0-nightly (8eb778d04, nightly-2026-11-13) and notify 9.0.0. Run from this case directory with both commits available in the Rspack clone. Use separate target directories. Skip the two worktree creation commands when reusing these checkouts. The driver asserts the observed regression.

```sh
repo="$HOME/git/rspack"
base="$repo/.codex/worktrees/rv18134e-base"
head="$repo/.codex/worktrees/rv18134e-head"
git -C "$repo" worktree add --detach "$base" cec0a758bc22413325d421a08fc24073d596011d
git -C "$repo" worktree add --detach "$head" 4d81a7e1338f04ae31204aed98d2c2f59ba45027
node verify.mjs "$base" "$head"
```
