# Replacing a directory symlink leaves a nested watch on the old target

[Rspack PR #18134](https://github.com/web-infra-dev/rspack/pull/18134)

Watch only `parent/ctx` with `follow_symlinks: false`. Initially it points to `old/`, containing `sub/old.js`. Unlink it and move a real directory containing `sub/new.js` into place. The two trees share a subdirectory name. The original target survives.

The example uses the real Linux filesystem and `FsWatcher`. An asynchronous ignore function holds the removal handlers until the replacement is in place and always returns false. No events are injected. A second run also watches `parent/sibling.js` to keep the parent alive independently of the guard.

| Observation | Merge base, either mode | PR head, with sibling | PR head, context alone |
| --- | --- | --- | --- |
| Replacement aggregate | ctx changed | ctx changed | none |
| Nested snapshot | new.js | new.js | old.js |
| Edit ctx/sub/new.js | ctx changed | ctx changed | no raw or aggregate callback |
| Create ctx/control.js | ctx changed | ctx changed | ctx changed |
| Edit old/sub/old.js | silent | silent | ctx changed |

The expected result in all four runs is the merge base column. The verifier asserts the observed regression and checks that removing all subscriptions clears both indices.

[Releasing the guard](https://github.com/web-infra-dev/rspack/blob/51864a9a5421894c07418710a854a2ba8137470d/crates/rspack_watcher/src/graph/actor.rs#L493-L507) can tear down the only parent node before its pending removal stat completes. [The completion returns early](https://github.com/web-infra-dev/rspack/blob/51864a9a5421894c07418710a854a2ba8137470d/crates/rspack_watcher/src/graph/actor.rs#L523-L546), skipping the subtree sweep. The root scan [reuses the existing subdirectory](https://github.com/web-infra-dev/rspack/blob/51864a9a5421894c07418710a854a2ba8137470d/crates/rspack_watcher/src/graph/dir_snapshot.rs#L212-L276). Its native watch still points at the former target.

## Run on Linux

Tested on Linux x86_64 5.15.120, Node.js 22.16.0, rustc 1.102.0-nightly (8eb778d04, nightly-2026-11-13), notify 9.0.0. From this directory, use separate clean worktrees. The driver builds an example against each checkout with its own target directory and removes the temporary example source after building.

```sh
repo="$HOME/git/rspack"
base="$repo/.codex/worktrees/review-18134-fd010f5"
head="$repo/.codex/worktrees/review-18134-51864a9"
git -C "$repo" worktree add --detach "$base" fd010f5a573e3aaf1b6b6ae37c32c862d549d627
git -C "$repo" worktree add --detach "$head" 51864a9a5421894c07418710a854a2ba8137470d
node verify.mjs "$base" "$head"
```
