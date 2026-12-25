# A file alias consumes the first explicit change for a missing directory

With `follow_symlinks` enabled, watch an existing directory `real` as a missing dependency and register the symlink `alias -> real` as a file dependency. After a quiet initial scan, update the directory mtime from 1600000000 to 1600000060 seconds since the Unix epoch. Both timestamps are old. Wait for the native event to settle, then call `trigger_event(real, Change)` twice in separate windows.

The missing subscription should ignore the native metadata change and receive the first explicit change once. That works on the PR when the alias subscription is absent. With the alias present, the [file subscription records the shared physical mtime](https://github.com/web-infra-dev/rspack/blob/7750092f28c9e667222069fd0bd9aaa42595733a/crates/rspack_watcher/src/graph/dispatch.rs#L277-L303) even though the missing subscription skipped the event. The [early duplicate check](https://github.com/web-infra-dev/rspack/blob/7750092f28c9e667222069fd0bd9aaa42595733a/crates/rspack_watcher/src/graph/dir_ingest.rs#L157-L170) drops the explicit change before dispatch.

Each path below received both a raw change and an aggregated change. All initial scans and second explicit calls were quiet.

| Subscriptions | Revision | Native metadata change | First explicit change |
| --- | --- | --- | --- |
| Both | Base | alias, real | None |
| Both | Head | alias | None |
| Missing only | Base | real | None |
| Missing only | Head | None | real |
| Both, no native change | Base and head | Skipped | alias, real |

The early duplicate check already suppressed the explicit event on base, where the real path had received the native notification. The regression is that the real path now receives neither notification. Both revisions still report the directory as existence-only and release the subscriptions on unwatch.

## Run on Linux

Use two clean Rspack worktrees at the following commits. From this case directory run

```sh
repo="$HOME/git/rspack"
base="$repo/.codex/worktrees/review18281-base"
head="$repo/.codex/worktrees/review18281-head"
git -C "$repo" worktree add --detach "$base" 31f4fb9bb714a70eb1fb8d9bfcc45bdf5132fd9d
git -C "$repo" worktree add --detach "$head" 7750092f28c9e667222069fd0bd9aaa42595733a
node verify.mjs "$base" "$head"
```

Verified on Linux x86_64 5.15.120, Node.js 22.16.0, nightly-2026-11-13 and notify 9.0.0. The driver builds a temporary Rust example against each worktree's own rspack_watcher and checks the observed regression and controls. It uses inotify, a 40 ms aggregate timeout and 350 ms observation windows. The Rust callbacks are measured directly. No JavaScript compilation is run.
