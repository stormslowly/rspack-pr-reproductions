# Revoking search permission on a watched context goes unnoticed when its mtime stays unchanged.

Watch a readable directory containing item.js. Change mode to 0600, verify reading item.js now fails with PermissionDenied, and restore mode 0700. The directory mtime stays unchanged. The context should invalidate when its file becomes inaccessible and again when access returns.

Base sends immediate and aggregate changes on both transitions. Head sends neither. Both keep the file timestamp. A later mtime change is still delivered. The directory was readable at initial scan, so recovery of previously unreadable directories cannot substitute for the lost notification.

## Run on macOS as a non-root user

Use clean worktrees for the merge base `0ca6b4431b50268df18a0b934baf4c1c46abbae2` and [PR #18046](https://github.com/web-infra-dev/rspack/pull/18046) at `7f62dbe24c043516a793221f20af8111453f297a`. Run from this directory.

```sh
node verify.mjs /path/to/base /path/to/head
```

Tested on macOS 27.0 arm64, Node 26.5.1, Rust nightly-2026-11-13, with each checkout's Cargo.lock. The script temporarily adds one example per checkout, builds the actual rspack_watcher crate and runs it using native filesystem events. Each observation window lasts 3 seconds. No events are injected. The script asserts the observed regression and a positive control.
