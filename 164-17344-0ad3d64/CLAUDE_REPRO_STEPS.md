# Creating the symlink after subscription leaves its eventual target unwatched

Subscribe to missing `project/linked-package/dist/entry.js` while `linked-package` does not exist. Once the watcher is active, create `linked-package` as a symlink to an absent external package. Write an independent control file and wait for its callback before creating the external target and its `dist` directory. Register an unrelated file with a second `watch()` call. After its callback confirms the registration, create `dist/entry.js` in the physical package directory.

| Observation | Merge base | PR head |
| --- | --- | --- |
| Second registration succeeds | Yes | Yes |
| Kernel watches the external dist directory | Yes | No |
| File creation delivered under the subscribed logical path | Yes | No |
| Independent control edit delivered | Yes | Yes |

Case 162 creates the dangling symlink before the initial subscription. This case creates the link after the subscription is active. With an absent target, the new link does not wake directory recovery, and the subsequent registration omits it from the set of symlinks to probe.

## Run on Linux

Verified on Linux x86-64 with Node.js 22.22.3. The merge base is `1d8ceb9dff1fda8e7eb4e6dc3bfa82ce54c2460d`; the reviewed head is `0ad3d64a31d465ebb0458bd52a884b863aaaf7bc`. Build each revision in a separate Rspack worktree with its pinned Rust toolchain.

```sh
CARGO_TARGET_DIR="$PWD/target" CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 cargo build --locked -p rspack_node --jobs 16
cp target/debug/librspack_node.so target/debug/rspack.node
```

From the case directory run the verifier with the two native bindings in base, head order.

```sh
node verify.mjs /path/to/base/target/debug/rspack.node /path/to/head/target/debug/rspack.node
```
