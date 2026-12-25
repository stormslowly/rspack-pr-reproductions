# A macOS rename destination becomes Change instead of Create

[Rspack PR #18134](https://github.com/web-infra-dev/rspack/pull/18134)

The driver runs the unchanged [context_link_resolution test](https://github.com/web-infra-dev/rspack/blob/4d81a7e1338f04ae31204aed98d2c2f59ba45027/crates/rspack_watcher_testing/tests/context_link_resolution.rs#L137-L221) on both trees. With symlink following enabled, edit and remove the target of a context link. Rename a regular file with the same aged mtime over that dangling link and deliver RenameMode::To through DirectoryAnalyzer.

The merge base reports Create and passes. The PR head reports Change for ctx/link and fails the assertion at line 207. This is the raw Rust event kind. The JS delivery layer currently maps both kinds to the change callback.

[The router classifies RenameMode::To as Create](https://github.com/web-infra-dev/rspack/blob/4d81a7e1338f04ae31204aed98d2c2f59ba45027/crates/rspack_watcher/src/event_source/common.rs#L253-L280) but sends all macOS renames through PathRemoved. [The parent stat sets appeared to false](https://github.com/web-infra-dev/rspack/blob/4d81a7e1338f04ae31204aed98d2c2f59ba45027/crates/rspack_watcher/src/graph/dir_lifecycle.rs#L144-L166), losing the destination semantics.

## Reproduce

Tested with macOS 27.0 arm64, Node.js 26.5.1, rustc 1.102.0-nightly (8eb778d04, nightly-2026-11-13) and notify 9.0.0. Run from this case directory with both commits available in the Rspack clone. Use separate target directories. Skip the two worktree creation commands when reusing these checkouts. The driver asserts the observed regression.

```sh
repo="$HOME/git/rspack"
base="$repo/.codex/worktrees/rv18134e-base"
head="$repo/.codex/worktrees/rv18134e-head"
git -C "$repo" worktree add --detach "$base" cec0a758bc22413325d421a08fc24073d596011d
git -C "$repo" worktree add --detach "$head" 4d81a7e1338f04ae31204aed98d2c2f59ba45027
node verify.mjs "$base" "$head"
```
