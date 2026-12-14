# Restoring the directory before retry leaves a missing dependency unwatched

Register a missing `project/generated/optional.js` while its directory exists. A generator moves `generated` away immediately before the kernel installs the watch. Both builds report the same error. Move the same directory back **before** retrying with an unrelated file. Once that retry delivers its callback, create `optional.js` and edit a separate subscribed control.

| Observation | Merge base | PR head |
| --- | --- | --- |
| Registration during the rename | Missing-path error | Missing-path error |
| Registration after restoration | Succeeds | Succeeds |
| Kernel watches the restored directory | Yes | No |
| Callback includes the new optional file | Yes | No |
| Independent edit delivered | Yes | Yes |

Case 161 left the directory absent throughout the retries. This case restores it while its parent still has no kernel watch, so the rename into place cannot wake the delegated directory. The timing helper performs a single real rename and calls the original `inotify_add_watch`. The fixture observes the actual Linux watch descriptors and native callbacks.

## Run on Linux

Verified on Linux x86-64 with Node.js 22.22.3. The merge base is `1d8ceb9dff1fda8e7eb4e6dc3bfa82ce54c2460d`; the reviewed head is `0ad3d64a31d465ebb0458bd52a884b863aaaf7bc`. Build each revision in a separate Rspack worktree with its pinned Rust toolchain.

```sh
CARGO_TARGET_DIR="$PWD/target" CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 cargo build --locked -p rspack_node --jobs 16
cp target/debug/librspack_node.so target/debug/rspack.node
```

From the case directory run the verifier with the two native bindings in base, head order. Case 163 also requires a C compiler.

```sh
node verify.mjs /path/to/base/target/debug/rspack.node /path/to/head/target/debug/rspack.node
```
