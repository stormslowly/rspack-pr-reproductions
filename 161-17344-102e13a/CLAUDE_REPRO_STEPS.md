# Later Linux watch requests keep trying a directory that moved

An existing native watcher has a working control subscription. Register a missing file under an existing generated directory. Move the directory away just before the real kernel watch is installed. Both versions report the first missing-directory error. While the directory is still away, make two separate watch requests that each add an unrelated existing file.

| Observation | Merge base | PR head |
| --- | --- | --- |
| Initial registration on the moved directory | Missing-path error | Missing-path error |
| Next two independent registrations | Both deliver their added file | Both return the same missing-path error |
| Nearest existing parent has an inotify watch after the retries | Yes | No |

The fixture borrows the registration timing helper from case 102. It performs one real rename and forwards the original call to the kernel. The defect here is the repeated registration error. In case 102 the retry completed and missed a later file event.

## Reproduce on Linux

Verified with Node.js 22.22.3 on Linux x86-64, using separate worktrees at merge base `1d8ceb9dff1fda8e7eb4e6dc3bfa82ce54c2460d` and PR head `102e13a4aede1214675c8ed32a41b4ee01cbcd15`. Both used the repository’s pinned Rust toolchain and the same development build settings. Each process loads its own worktree’s binding. The verifier reads the actual inotify watches from `/proc/self/fdinfo` and observes the native aggregate callback.

In each exact checkout, build the binding and give it a Node addon filename.

```sh
CARGO_TARGET_DIR="$PWD/target" CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 cargo build --locked -p rspack_node --jobs 16
cp target/debug/librspack_node.so target/debug/rspack.node
```

From the case directory, run the comparison with the base path first. A C compiler is required to build the timing helper.

```sh
node verify.mjs /path/to/base/target/debug/rspack.node /path/to/head/target/debug/rspack.node
```
