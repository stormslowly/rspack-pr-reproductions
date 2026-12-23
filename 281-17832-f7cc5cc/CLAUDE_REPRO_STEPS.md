# A projected file bypasses an exact ignore rule

Watch `src` with `followSymlinks` and set `ignored` to the absolute path of `src/pkg/generated.js`. Compare a regular `pkg` directory with a symlink to a separate `data` directory. Edit the generated file and a sibling source file separately.

The generated file should stay out of the snapshot and both notification streams. The source file should remain observable. [Watchpack's regression test](https://github.com/webpack/watchpack/blob/8ed656a7a3b880936fc16141c27379bcb68f3b37/test/Watchpack.test.js#L1879-L1928) checks logical path filtering.

Each cell lists snapshot membership, a raw event at the logical path and a batch for `src`, in that order.

| Revision and layout | generated.js | source.js |
| --- | --- | --- |
| Base, directory | no / no / no | yes / yes / yes |
| Base, link | no / no / no | no / no / no |
| Head, directory | no / no / no | yes / yes / yes |
| Head, link | yes / yes / yes | yes / yes / yes |

Base skips nested directory links. Head starts watching the real target, filters the physical file names and restores the logical prefix only after filtering. An edit to the excluded output can now trigger a rebuild.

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
