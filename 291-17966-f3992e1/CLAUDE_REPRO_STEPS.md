# Widening a recursive macOS watch misses a same-mtime directory replacement

[Rspack #17966](https://github.com/web-infra-dev/rspack/pull/17966)

Start with four files in separate directories under src. Replace src/d0 with a directory containing different bytes at the same file path and modification time. Add an external sibling directory to widen the recursive watch from src to its parent. A trace logger holds a real FSEvents callback for an unrelated marker for 1.8 seconds to control ordering. It neither injects nor filters events. The driver temporarily exposes notify's existing log dependency to the example and restores both Cargo files.

The raw and aggregate change handlers should both report d0 and the time entry should update. They do on the base. On head neither handler receives d0, and its time entry is unchanged even after the delayed rescan and two later control edits. Both control edits are delivered. The file on disk contains the new bytes.

| Operation | Base | Head |
| --- | --- | --- |
| Add the 21st sibling under the same root, preserving mtime | reported | reported |
| Widen from src to its parent, preserving mtime | reported | missed |
| Widen from src to its parent, changing mtime | — | reported |

[Case 284](../284-17966-bdc339c) used the old 20-directory threshold. Here the [common root changes](https://github.com/web-infra-dev/rspack/blob/f3992e17bedddd3d0945f445c3ab4978656873fc/crates/rspack_watcher/src/event_source/macos.rs#L150-L163) on the fifth subscription. Both [rescan paths](https://github.com/web-infra-dev/rspack/blob/f3992e17bedddd3d0945f445c3ab4978656873fc/crates/rspack_watcher/src/graph/actor.rs#L459-L468) use incremental scans without the directory replacement flag.

## Run on macOS

Tested on macOS 27.0 arm64, Node v26.5.1, Rust nightly-2026-11-13 (8eb778d04), notify 9.0.0. Run from this case directory with clean Rspack worktrees. The driver builds only its Rust example in each checkout and removes the temporary source afterward.

```sh
repo="$HOME/git/rspack"
base="$repo/.codex/worktrees/17966-291-base"
head="$repo/.codex/worktrees/17966-291-head"
git -C "$repo" worktree add --detach "$base" d0b19fc840d5075e1ed640bf10b208eea8569a7d
git -C "$repo" worktree add --detach "$head" f3992e17bedddd3d0945f445c3ab4978656873fc
RUSTC_WRAPPER= RUSTC_WORKSPACE_WRAPPER= node verify.mjs "$base" "$head"
```
