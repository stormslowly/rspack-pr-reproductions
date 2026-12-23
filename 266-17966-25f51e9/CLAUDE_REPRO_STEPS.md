# `reduce_plan` skips active auxiliary `parent_watches` with empty `values`, over-merging into shared ancestors on macOS

[Rspack PR #17966](https://github.com/web-infra-dev/rspack/pull/17966)

Watch 12 sibling child directories under distinct parents (`root/p00/child` through `root/p11/child`) with `NativeReducePlanProbe::new(20)` (matching `DEFAULT_MACOS_WATCH_LIMIT = 20`). Together with their 12 auxiliary `parent_watches` (`root/p00`..`root/p11`), the 24 watches exceed the limit of 20. `plan_macos_watches` (`macos.rs:206-210`) inserts each `root/p_i` into `combined` with `Vec::new()` so `reduce_plan` can fold `p_i + p_i/child -> p_i (Recursive)` down to the hysteresis target (18).

However, `reduce_plan` (`reduce_plan.rs:123`) excludes any node matching `node.children.len() == 1 && node.values.is_empty()` instead of `!node.active`. Because every auxiliary parent `root/p_i` has 1 child and empty `values`, none of them enter `candidates`, forcing `reduce_plan` to jump up to `root` and watch the entire shared ancestor `root` recursively (plus `owner_path(root)` as its parent watch).

The working control on the same PR head acquires `root/p_i` directly alongside `root/p_i/child` (giving `root/p_i` non-empty `values` in `reduce_plan`), which folds 6 `p_i` pairs into `p_i (Recursive)` and keeps `root` non-recursive without touching `owner_path(root)`.

| Case on PR head (`25f51e9b`) | `watched_count` | `watched_root` | `watched_root_parent` | `watched_parents` | `recursive_covered` |
| --- | --- | --- | --- | --- | --- |
| Working control (non-empty `values` at `p_i`) | `19` | `true` (NonRecursive) | `false` | `12` | `6` |
| Auxiliary `parent_watches` (empty `values` at `p_i`) | `2` | `true` (Recursive) | `true` | `0` | `12` |

## Reproduce

Tested on macOS 27.0 (Build 26A428, arm64), Node.js v22.23.2, Rust 1.102.0-nightly (`8eb778d04 2026-11-12`). Run from this case directory against a disposable Rspack worktree at the reviewed PR head:

```sh
repo="$HOME/git/rspack"
head="$repo/.antigravity/worktrees/pr17966-head"
git -C "$repo" fetch origin refs/pull/17966/head
git -C "$repo" worktree add --detach "$head" 25f51e9bca4367310af6d1bc9dac44d74dac2546
bash build.sh "$head"
node verify.mjs "$head"
```
