# Unlinking a replacement symlink is missed outside a shared recursive root

[Rspack #17966](https://github.com/web-infra-dev/rspack/pull/17966)

Watch a file in a real directory under /private and an independent control file under /Users with follow_symlinks disabled. Replace the real directory with a symlink using renamex_np(RENAME_SWAP). Wait for the replacement callback and a subsequent edit at the target before unlinking the symlink. The target survives.

The logical file should trigger both removal handlers and drop out of the set of present files. On the base both happen. On head neither callback fires and the file still has a present time entry after the later control edit. An already symlinked directory works on both revisions. All runs delivered the target edit and the independent control edit without watcher errors.

In [case 286](../286-17966-b57e5b7) the control path shares a recursive ancestor with the link under the new plan. That layout now works. This case separates the two top-level groups so no unrelated subscription watches the link's parent. The [replacement path](https://github.com/web-infra-dev/rspack/blob/f3992e17bedddd3d0945f445c3ab4978656873fc/crates/rspack_watcher/src/graph/actor.rs#L498-L510) reacquires the canonical target without adding a ParentGuard.

Use a Mac whose temporary directory is under /private and whose home directory is under /Users.

## Run on macOS

Tested on macOS 27.0 arm64, Node v26.5.1, Rust nightly-2026-11-13 (8eb778d04), notify 9.0.0. Run from this case directory with clean Rspack worktrees. The driver builds only its Rust example in each checkout and removes the temporary source afterward.

```sh
repo="$HOME/git/rspack"
base="$repo/.codex/worktrees/17966-290-base"
head="$repo/.codex/worktrees/17966-290-head"
git -C "$repo" worktree add --detach "$base" d0b19fc840d5075e1ed640bf10b208eea8569a7d
git -C "$repo" worktree add --detach "$head" f3992e17bedddd3d0945f445c3ab4978656873fc
RUSTC_WRAPPER= RUSTC_WORKSPACE_WRAPPER= node verify.mjs "$base" "$head"
```
