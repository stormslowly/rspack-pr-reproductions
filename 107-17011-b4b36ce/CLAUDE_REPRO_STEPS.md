# Resolver heap snapshots lose the contents of an owned filesystem

The input is a public `ResolverGeneric` that owns an in-memory filesystem with one JavaScript module. The case resolves `./entry` and profiles the resolver with `FlameGraphBuilder::with_shared_ownership()`. It repeats the operation after growing the module from zero bytes to 8 MiB. Each snapshot has a fresh resolver and filesystem as well as the same options and request.

## Run

Use Linux, Node.js, Git and the repository’s pinned Rust toolchain. From a clone of web-infra-dev/rspack, prepare two worktrees.

```sh
git fetch origin main refs/pull/17011/head
git worktree add --detach ../rspack-17011-base d1f223786fcccf34caee742df84a9ed7e417c836
git worktree add --detach ../rspack-17011-head b4b36ce51d4bcbc5d959522f15591205200d13be
```

From this case directory, run the comparison with absolute checkout paths.

```sh
CARGO_PROFILE_DEV_DEBUG=0 node verify.mjs /path/to/rspack-17011-base /path/to/rspack-17011-head
```

The runner stages the example temporarily in each checkout and builds it with that revision’s `scripts/allocative-driver.mjs`, the resolver and path crates’ allocative features, and `--cfg=allocative`. It uses separate target directories. The driver uses the pinned nightly’s `rustc-dev` component. Verified on x86_64 Linux with Node 24.19.0 and rustc 1.102.0-nightly (8eb778d04).

| Resolver snapshot | Empty module | 8 MiB module | Reported growth |
| --- | ---: | ---: | ---: |
| Merge base `d1f2237` | 2,444 B | 8,391,052 B | 8,388,608 B |
| PR head `b4b36ce` | 2,460 B | 2,460 B | 0 B |

All four runs resolve `/project/entry.js`. The filesystem owns the buffer throughout each snapshot, so growing it should add 8,388,608 bytes on both revisions. On the PR head the profiler emits an “Unobserved nested allocations” warning for `dyn FileSystem`. The measured totals cover the resolver as the snapshot root.
