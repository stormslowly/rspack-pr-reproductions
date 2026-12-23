# Moving the watch root up leaves two owners for one symlink target

[Rspack #17832](https://github.com/web-infra-dev/rspack/pull/17832) at `0d6ee85` shares the parent's scope when attaching a new subdirectory. This case checks a child already holding its own scope.

## Run on Linux

Use disposable worktrees. The build adds a standalone example in each worktree and compiles the actual Rust watcher with separate targets. The comparison uses Watchpack from source.

```sh
repo="$HOME/git/rspack"
base="$repo/.codex/worktrees/hierarchy-base"
head="$repo/.codex/worktrees/hierarchy-head"
wp="$HOME/git/watchpack/.codex/worktrees/hierarchy-control"
target=$(mktemp -d)
git -C "$repo" worktree add --detach "$base" 1c850d5af338b963cb3a8fcec53093f207f4920d
git -C "$repo" worktree add --detach "$head" 0d6ee8537d525c4d6cac6aed07682707a3170857
git -C "$HOME/git/watchpack" worktree add --detach "$wp" 8ed656a7a3b880936fc16141c27379bcb68f3b37
npm install --prefix "$wp" --omit=dev --ignore-scripts --no-package-lock
bash build.sh "$base" "$head" "$target"
node verify.mjs "$target" "$wp"
```

Tested on Linux x86_64 with Rust nightly-2026-11-13, Node v22.16.0 and Watchpack 2.8.1 at the commit above.

## Expected behavior

Create `src/first/link` and `src/first/second/pkg` pointing to the same external directory containing `m.js`. Compare a fresh watch of `src/first/` with watching `src/first/second` first and replacing it with `src/first/` in one update. Both end with the same sole root. Only one link should expand to `m.js` in each snapshot. Either owner is valid.

## Observed behavior

| Watcher | Fresh parent | Child to parent |
| --- | --- | --- |
| Base | 0 paths | 0 paths |
| Head | 1 path | 2 paths |
| Watchpack, directories only | 1 path | 1 path |

The base does not follow nested directory links. The head exports both `link/m.js` and `second/pkg/m.js` after moving the root. The verifier separately records raw edits, checks that the parent receives one aggregate batch and checks cleanup after unwatch. Raw event counts can vary.

Watchpack closes the old child when it loses its last reference. A separate control keeps a file subscription in the child. Watchpack then reuses the child, keeps its old scope and also exports both paths. This limits the comparison to the directories-only transition.
