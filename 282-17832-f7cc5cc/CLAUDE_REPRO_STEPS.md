# Changing the root of mutually linked directories drops file notifications

Create two packages with `a/toB -> b` and `b/toA -> a`. Compare a fresh watch of B with watching A first and switching to B by adding B and removing A in one call. Both end with only B subscribed. Edit A's file and B's file separately.

After the switch, B should observe A through `b/toA/file.js` exactly as a fresh watch of B does. Each cell lists snapshot membership, the raw event and the batch for B.

| Revision and registration | A via B | B's own file |
| --- | --- | --- |
| Base, fresh or switched | no / no / no | yes / yes / yes |
| Head, fresh | yes / yes / yes | yes / yes / yes |
| Head, switched | no / no / no | yes / yes / yes |

Base skips both nested links. On head, A initially projects B correctly. B cuts the reverse link while A is an ancestor. Reusing B as the only root leaves that cut in place. The surviving subscription misses edits until the graph is rebuilt.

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
