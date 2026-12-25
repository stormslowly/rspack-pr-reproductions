# A missing dependency hides an empty directory replacement through an alias

Create `alias -> parent`. Watch the context `alias/ctx`, the file `alias/sibling.js` and the missing dependency `parent/ctx/missing.js`. Move the ordinary empty directory `parent/ctx` aside and rename another empty directory into its place. Both directories have the same old mtime. The alias is unchanged.

The context should report the replacement and advance its safe time. A missing dependency reached via the direct path should not suppress the context notification.

| Observation | Merge base | PR head |
| --- | --- | --- |
| Replacement with the missing dependency | Raw remove/change and aggregate change for alias/ctx | No raw or aggregate event |
| Context safe time in the verified run | 123010 to 1798180898390 | 123010 to 123010 |
| Control without the missing dependency | Notified | Notified |

[The parent stat](https://github.com/web-infra-dev/rspack/blob/a4eff9b9e4ef87a3e9924b1cebe889c2a73f1372/crates/rspack_watcher/src/graph/dir_lifecycle.rs#L105-L128) uses the alias path but inherits the skip flag from the sweep of the direct path. Refreshing the empty alias directory by scanning its children alone produces no change.

The driver also writes to the replacement and the moved-away tree. With the missing subscription, both revisions missed the later write to new.js in the verified run. That separate behavior predates the PR. The regression here is the missed replacement itself. Both revisions clear the indices after unwatch.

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
