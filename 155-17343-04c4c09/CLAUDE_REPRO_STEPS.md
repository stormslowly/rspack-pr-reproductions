# A retained file stops reporting edits when a directory symlink moves

[Rspack #17343](https://github.com/web-infra-dev/rspack/pull/17343) on Linux 5.15.120 x86_64, Node 22.16.0, Rust nightly-2026-11-13 and notify 8.2.2.

Use clean Rspack worktrees at the two revisions below. From this directory run

```sh
node verify.mjs /path/to/base /path/to/head
```

The runner temporarily adds a single integration test to each worktree, builds it in a separate Cargo target directory per revision and checks for the regression. It needs no JS binding.

1. Register link/index.js with link pointing to a, then independently register a/keep.js. Use the default follow_symlinks=false.
2. Write a/keep.js and confirm that the aggregate callback reports it.
3. Atomically replace link with a symlink to b. Call FsWatcher::watch with empty deltas, retaining both subscriptions.
4. Write a/keep.js again. Wait about three seconds for its callback.

Both writes should be delivered. The runner succeeds when it observes the following difference.

| Revision | Before | After |
| --- | --- | --- |
| Base 1d8ceb9dff1fda8e7eb4e6dc3bfa82ce54c2460d | true | true |
| Head 04c4c09eab49755cd20ac86eb3a9f87f46298ad7 | true | false |

The [stale inode branch](https://github.com/web-infra-dev/rspack/blob/04c4c09eab49755cd20ac86eb3a9f87f46298ad7/crates/rspack_watcher/src/disk_watcher.rs#L306-L308) drops the shared inode returned by unwatch_path. Removing the alias invalidates the shared inotify descriptor while the real directory still appears current in the cache.
