# macOS misses unlink after a watched directory becomes a symlink

[Rspack #17966](https://github.com/web-infra-dev/rspack/pull/17966) removes the extra watch on the logical parent. A directory that was real at registration has no ParentGuard. When it is atomically replaced with a symlink, [the replacement handler](https://github.com/web-infra-dev/rspack/blob/b57e5b72f9eb051a3e25b34be960be2f3936f4b1/crates/rspack_watcher/src/graph/actor.rs#L498-L510) reacquires a watch on the target without establishing a guard for the new link.

## Run on macOS

Run from this directory with Xcode command line tools, Rust and Node. The driver builds a temporary example in each checkout and removes its source on exit. Tested on macOS 27.0 arm64, Node v26.5.1, rustc 1.102.0-nightly (8eb778d04), notify 9.0.0.

```sh
repo="$HOME/git/rspack"
base="$repo/.codex/worktrees/17966-link-base"
head="$repo/.codex/worktrees/17966-link-head"
git -C "$repo" worktree add --detach "$base" d0b19fc840d5075e1ed640bf10b208eea8569a7d
git -C "$repo" worktree add --detach "$head" b57e5b72f9eb051a3e25b34be960be2f3936f4b1
RUSTC_WRAPPER= RUSTC_WORKSPACE_WRAPPER= node verify.mjs "$base" "$head"
```

Watch workspace/pkg/index.js and an independent control file with follow_symlinks disabled. Exchange pkg with a staged directory symlink via renamex_np(RENAME_SWAP). Wait for a change at the logical path, edit the physical target and wait for that change as well. Unlink pkg while the target remains. A later edit to the control file must still arrive.

The logical file should disappear from the set of present files and trigger both removal handlers. The initial-link control makes the same swap before registration.

| Revision | Link created | Raw removal | Aggregate removal | Snapshot still present |
| --- | --- | --- | --- | --- |
| d0b19fc | before registration | yes | yes | no |
| d0b19fc | during watch | yes | yes | no |
| b57e5b7 | before registration | yes | yes | no |
| b57e5b7 | during watch | no | no | yes |

All four runs received the target edit and the later control edit. No watcher error was reported. This happens with just two watched files.
