# The first edit after re-registering a recovered file symlink is lost on Linux

With `follow_symlinks: true`, subscribe to `app/entry.js -> ../ext/pkg/real.js` and a control file in `app`. The link is absolute in the fixture. Only `ext` exists on the target side. Create `pkg`, write `real.js` and wait for the aggregate callback for `entry.js`. Pause and call `watch()` again. The first run retains the file with an empty delta. The second starts with a missing dependency and moves it to files on the second call.

Both edits should arrive after the second registration. The probe inspects the target directory inode in `/proc/self/fdinfo` before and after the call, writes both files and waits up to two seconds for their aggregate callbacks. Each run uses a fresh process and directory.

| Revision | Target watched before | After | Link edit | Control edit |
| --- | --- | --- | --- | --- |
| Merge base `4d153dd904659d052b55a9e963e9569840faa178` | yes | yes | yes | yes |
| Main after #17374 `80e0b6a7d0bfae9303a5724fc81d76e781bde443` | yes | yes | yes | yes |
| #17382 `512a4c8c92477e30d2d1fcd5e63e13355b153f9b` | yes | no | no | yes |

The [recovery scan](https://github.com/web-infra-dev/rspack/blob/512a4c8c92477e30d2d1fcd5e63e13355b153f9b/crates/rspack_watcher/src/events/recover.rs#L210-L218) now registers `pkg` while the recursive watch on `ext` still covers it. On the next registration [notify 8.2.2](https://github.com/notify-rs/notify/blob/603674a8c7b7dfa396b2cc9925f75606a18bf295/notify/src/inotify.rs#L475-L502) removes descendant descriptors when unwatching `ext`. [DiskWatcher](https://github.com/web-infra-dev/rspack/blob/512a4c8c92477e30d2d1fcd5e63e13355b153f9b/crates/rspack_watcher/src/disk_watcher.rs#L151-L179) still has the child pattern and skips installation. Tracing the retained case with `strace -f -e inotify_add_watch,inotify_rm_watch` showed both descriptors removed and only the base reinstalling the child.

## Repeat

Use three separate clean Rspack worktrees at the exact revisions above. Set `BASE`, `MAIN` and `HEAD_TREE` to their absolute paths. Run from this case directory on Linux with procfs. Verified with Linux 5.15.120 x86_64, Node.js 22.16.0, rustc 1.102.0-nightly (8eb778d04) and the locked dependencies. Each worktree needs its own Cargo target directory.

```sh
set -eu
for tree in "$BASE" "$MAIN" "$HEAD_TREE"; do
  mkdir -p "$tree/crates/rspack_watcher/examples"
  cp rewatch.rs "$tree/crates/rspack_watcher/examples/"
  (cd "$tree" && CARGO_TARGET_DIR="$tree/target" CARGO_PROFILE_DEV_DEBUG=0 cargo build --locked -p rspack_watcher --example rewatch)
done
node verify.mjs "$BASE/target/debug/examples/rewatch" "$MAIN/target/debug/examples/rewatch" "$HEAD_TREE/target/debug/examples/rewatch"
```

The verifier asserts the observed regression for both scenarios. To check a fix, expect `after=true edit=true` on the updated head as well.
