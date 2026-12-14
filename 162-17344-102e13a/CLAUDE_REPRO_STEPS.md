# A later Linux watch request misses a newly available symlink target

Create a directory symlink, `project/linked-package`, pointing to an external package that does not exist yet. Register `linked-package/dist/entry.js` as missing and subscribe to a control file in a separate directory. Create the external package and its `dist` directory without modifying the symlink. Call `watch()` again to add an unrelated file, retain the original missing dependency, and wait for confirmation that the new request was applied. Finally create `entry.js` in the physical directory.

| Observation | Merge base | PR head |
| --- | --- | --- |
| Kernel watches the external dist directory after the second request | Yes | No |
| Creation reported under the subscribed logical path | Yes | No |
| Independent control edit delivered | Yes | Yes |

The symlink stays in place throughout. The base analyzer rechecks symlink-dependent paths on a new watch request. The PR still considers the directory absent when its target appears outside existing watch coverage.

## Reproduce on Linux

Verified with Node.js 22.22.3 on Linux x86-64, using separate worktrees at merge base `1d8ceb9dff1fda8e7eb4e6dc3bfa82ce54c2460d` and PR head `102e13a4aede1214675c8ed32a41b4ee01cbcd15`. Both used the repository’s pinned Rust toolchain and the same development build settings. Each process loads its own worktree’s binding. The verifier reads the actual inotify watches from `/proc/self/fdinfo` and observes the native aggregate callback.

In each exact checkout, build the binding and give it a Node addon filename.

```sh
CARGO_TARGET_DIR="$PWD/target" CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 cargo build --locked -p rspack_node --jobs 16
cp target/debug/librspack_node.so target/debug/rspack.node
```

From the case directory, run the comparison with the base path first.

```sh
node verify.mjs /path/to/base/target/debug/rspack.node /path/to/head/target/debug/rspack.node
```
