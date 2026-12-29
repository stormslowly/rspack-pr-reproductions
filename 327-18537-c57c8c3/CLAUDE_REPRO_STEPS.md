# First edit aborts a running watcher under file descriptor pressure

[Rspack PR #18537](https://github.com/web-infra-dev/rspack/pull/18537) initializes the shared timer on the first pending wait. On Linux that requires descriptors for epoll, eventfd and timerfd. A process close to its open file limit can still watch and edit a file but fail to allocate all three descriptors.

## Reproduce

Use Linux x86_64, Node.js 22.16.0, rustc 1.102.0-nightly (8eb778d04, nightly-2026-11-13) and the checked-in Cargo.lock in each clean Rspack worktree. The example uses the workspace dev profile with panic set to abort.

- BASE is the merge base at `0fc2ea2bce167f962a61ba6a9d9910e84565f569`.
- HEAD is the reviewed revision at `c57c8c3f579912d5314bb54009450949d83dd5a7`.

From this directory, pass the two worktree paths.

```sh
node verify.mjs "$BASE" "$HEAD"
```

The script temporarily adds an example to each watcher crate, builds it and removes the source. Each child has a soft file descriptor limit of 128. After watch registration the example holds open files to simulate pressure, writes to an already open entry.js and closes it. It uses the real Linux filesystem watcher and a 5 ms aggregate timeout. Each run starts a new process so the timer cannot already be initialized.

## Expected and observed

Each change should reach the aggregate callback and allow a clean shutdown. A resource error should be reported to the caller if the timer cannot start.

| Free descriptors after closing entry.js | Merge base | Reviewed revision |
| --- | --- | --- |
| 8 | change → aggregate → closed | change → aggregate → closed |
| 2 | change → aggregate → closed | change → SIGABRT before aggregate |

Three runs gave the same results. The panic came from `crates/rspack_watcher/src/timer/driver.rs:71` with `initialize shared mio timer` and OS error 24 (Too many open files). The verifier checks the abort and missing aggregate independently of when the change callback runs.
