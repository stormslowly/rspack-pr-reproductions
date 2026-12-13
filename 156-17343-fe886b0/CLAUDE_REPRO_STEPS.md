# Linux context registration scans the growing watch map once per directory

The fixture subscribes to one context directory using the production Rust API, `FsWatcher::watch`. Its immediate children are empty directories. The timer starts after creating the tree and ends when initial registration and scanning return. Each trial uses a fresh directory and watcher. No recursive missing-dependency subscriptions are requested.

On base, adding a discovered directory uses hash lookups for its two possible modes. On head, each discovered directory checks for recursive coverage by iterating all active entries. Every entry in this fixture is nonrecursive, so the total number of entries examined grows quadratically. A larger context consequently delays readiness for the first build in watch mode. [Coverage check](https://github.com/web-infra-dev/rspack/blob/fe886b06ead36f7294804b080698496298f14757/crates/rspack_watcher/src/disk_watcher.rs#L351-L358)

## Run

Use Linux with an inotify watch quota above 32,001, Node.js and the repository Rust toolchain. Check out the two revisions in separate worktrees and pass their paths in this order.

```sh
git worktree add --detach /tmp/rspack-base-156 1d8ceb9dff1fda8e7eb4e6dc3bfa82ce54c2460d
git worktree add --detach /tmp/rspack-head-156 fe886b06ead36f7294804b080698496298f14757
node verify.mjs /tmp/rspack-base-156 /tmp/rspack-head-156
```

The verifier runs three trials of each size per revision, using Cargo's test profile with opt-level 3 for the watcher crate. It compares median registration times at 32,000 directories. Absolute wall times depend on the host.

## Observed median of three trials

| Child directories | Base 1d8ceb9 | Head fe886b0 |
| ---: | ---: | ---: |
| 8,000 | 411 ms | 550 ms |
| 32,000 | 1,859 ms | 4,218 ms |

Measured on Linux 5.15.120 x86-64 with Node.js 22.16.0 and rustc 1.102.0-nightly (8eb778d04). The 32,000-directory trials took 1805, 1859 and 1869 ms on base and 4218, 4377 and 4126 ms on head.
