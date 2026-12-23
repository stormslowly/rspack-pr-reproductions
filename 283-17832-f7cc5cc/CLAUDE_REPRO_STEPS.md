# Unique shortcut targets still make snapshot size grow exponentially

Watch a chain of ordinary `d` directories containing a single `leaf.js` at the bottom. In every directory with a grandchild, put one `shortcut -> d/d` symlink. Each shortcut has a distinct canonical target. This isolates the projection cost from the duplicate ownership in [case 278](../278-17832-f7cc5cc).

The snapshot should keep the ordinary path and bound the extra work per followed target. The head enumerates every route that advances one or two levels at a time. Removing the visited marker on return allows the next branch to expand the entire suffix again. The number of paths to the leaf follows the Fibonacci recurrence even with one owner per target.

| Depth | Base directories | Head directories | Base leaf paths | Head leaf paths |
| --- | --- | --- | --- | --- |
| 8 | 9 | 88 | 1 | 34 |
| 12 | 13 | 609 | 1 | 233 |
| 16 | 17 | 4,180 | 1 | 1,597 |

The verifier checks the physical leaf and distinct path counts. It stops at depth 16. Snapshot collection runs synchronously when the caller asks for watch information.

## Reproduce on Linux

Use two clean Rspack worktrees with separate Cargo targets. The verifier checks both commits and loads each worktree's local native binding. Run from this case directory.

```sh
repo="$HOME/git/rspack"
base="$repo/.codex/worktrees/repro-17832-base"
head="$repo/.codex/worktrees/repro-17832-head"
git -C "$repo" worktree add --detach "$base" 1c850d5af338b963cb3a8fcec53093f207f4920d
git -C "$repo" worktree add --detach "$head" f7cc5cc62f6914bf6607fbcc312f09549de54301
for tree in "$base" "$head"; do
  (cd "$tree" && pnpm install --prefer-offline && CARGO_TARGET_DIR="$tree/target" pnpm run build:binding:dev)
done
node verify.mjs "$base" "$head"
```

Tested with [Rspack #17832](https://github.com/web-infra-dev/rspack/pull/17832), Linux 5.15.120.bsk.3-amd64, Node v22.16.0 and the development bindings for the revisions above (Rust nightly-2026-11-13). The verifier asserts the observed behavior on these revisions.
