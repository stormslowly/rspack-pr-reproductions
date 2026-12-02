# A resolver can no longer borrow the caller’s filesystem state

The consumer wraps real filesystem operations and counts metadata requests in a caller-owned `AtomicUsize`. It creates a resolver and resolves `./entry` while the counter is still in scope. The control gives the same counter static storage. Both runs use the public `ResolverGeneric::new_with_file_system` constructor and the same `entry.js`.

## Run

Use Git, Node.js, rustup and Cargo on Linux. From a clone of web-infra-dev/rspack, prepare the two revisions.

```sh
git fetch origin main refs/pull/17011/head
git worktree add --detach ../rspack-17011-base d1f223786fcccf34caee742df84a9ed7e417c836
git worktree add --detach ../rspack-17011-head b4b36ce51d4bcbc5d959522f15591205200d13be
```

From this case directory, pass the absolute paths to the two worktrees.

```sh
node verify.mjs /path/to/rspack-17011-base /path/to/rspack-17011-head
```

The runner builds a downstream crate against each checkout in a separate Cargo target directory. It uses the checkout’s lockfile, pinned nightly and default resolver features. Verified on x86_64 Linux with Node 24.19.0 and rustc 1.102.0-nightly (8eb778d04).

| Counter storage | Merge base `d1f2237` | PR head `b4b36ce` |
| --- | --- | --- |
| Local to the calling function | Resolved `./entry` to `entry.js` | Cargo exited 101 with E0597 |
| Static | Resolved `./entry` to `entry.js` | Resolved `./entry` to `entry.js` |

The expected result is a successful resolution in all four runs. On the PR head, the constructor requires the local borrow to last for `'static`. The verifier checks the compiler code and lifetime diagnostic as well as the three successful resolutions.
