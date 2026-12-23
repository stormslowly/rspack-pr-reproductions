# Deleting a symlinked directory is missed when its target is under a folded recursive root on macOS

[Rspack PR #17966](https://github.com/web-infra-dev/rspack/pull/17966)

Watch 24 real directories (`real/d_00..d_23`) together with a symlinked directory (`links/alias -> real/d_00`) in a separate directory tree using `FsWatcher` with `follow_symlinks: true`. `MacosEventSource::acquire` records both `real` and `links` in `entry.parent_watches` for `links/alias`, and sets `watch_path = real/d_00`.

Because 24 watch paths exceed `DEFAULT_MACOS_WATCH_LIMIT = 20`, `real` folds into a `Recursive` FSEvents root covering `real/d_00` (and therefore `links/alias`). In `collect_uncovered_parents`, the `RecursiveMode::Recursive` branch only inspects `owner_path(path)` and skips `entry.parent_watches` for all member entries, dropping the auxiliary watch on `links`.

After a warm-up edit on `real/d_02/index.js`, remove the symlink `links/alias` (leaving `real/d_00` intact), then edit `real/d_01/index.js` as a causal barrier on the same FSEvents stream.

| Revision | `before_present` | `agg_deleted_alias` | `raw_deleted_alias` | `after_is_null` | `control_changed` |
| --- | --- | --- | --- | --- | --- |
| Merge base (`8192bfbb`) | `true` | `true` | `true` | `true` | `true` |
| PR head (`25f51e9b`) | `true` | `false` | `false` | `false` | `true` |

## Reproduce

Tested on macOS 27.0 (Build 26A428, arm64), Node.js v22.23.2, Rust 1.102.0-nightly (`8eb778d04 2026-11-12`). Run from this case directory against two disposable Rspack worktrees at the merge base and reviewed PR head:

```sh
repo="$HOME/git/rspack"
base="$repo/.antigravity/worktrees/pr17966-base"
head="$repo/.antigravity/worktrees/pr17966-head"
git -C "$repo" fetch origin refs/pull/17966/head
git -C "$repo" worktree add --detach "$base" 8192bfbb6ff80599460a7b8fab261951f139fff9
git -C "$repo" worktree add --detach "$head" 25f51e9bca4367310af6d1bc9dac44d74dac2546
bash build.sh "$base" "$head"
node verify.mjs "$base" "$head"
```
