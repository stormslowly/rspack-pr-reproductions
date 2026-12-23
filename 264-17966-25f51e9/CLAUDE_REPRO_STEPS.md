# Renaming a folded ancestor directory drops removal events on macOS

[Rspack PR #17966](https://github.com/web-infra-dev/rspack/pull/17966)

Watch 36 files across three groups under a common directory (`group/mid_a/sub_00..11/index.js`, `group/mid_b/sub_00..11/index.js`, and `group/top_00..11/index.js`) with `FsWatcher`. Because 36 watched directories exceed `DEFAULT_MACOS_WATCH_LIMIT = 20`, `MacosEventSource` folds `group/mid_a` and `group/mid_b` into `Recursive` FSEvents watches. Neither `group/mid_a` nor `group` itself is registered in `RouterState::canonical_to_dirs`.

After a warm-up edit on `group/top_01/index.js` confirms FSEvents delivery, rename `group/mid_a` to `group/mid_a_moved`, then edit `group/top_00/index.js` as a causal barrier on the same FSEvents stream. Because `route_notify_event` only looks up exact `path` (`self_dirs`) and `owner_path(&path)` (`parent_dirs`) keys in `RouterState::canonical_to_dirs`, the `ROOT_CHANGED` / `ITEM_RENAMED` event for `group/mid_a` matches nothing and is silently dropped.

| Revision | `before_entry` | `agg_deleted` | `raw_deleted` | `after_is_null` | `control_changed` |
| --- | --- | --- | --- | --- | --- |
| Merge base (`8192bfbb`) | `true` | `12` | `12` | `true` | `true` |
| PR head (`25f51e9b`) | `true` | `0` | `0` | `false` | `true` |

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
