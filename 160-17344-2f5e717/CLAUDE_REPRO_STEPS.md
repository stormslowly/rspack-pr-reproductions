# A directory created during initial watch registration can hide a generated dependency

Register one missing file, `project/generated/nested/entry.js`, with the native watcher. At first only `project` exists. After the analyzer selects it, a generator creates `generated` before the kernel starts watching `project`. Later the generator creates `nested/entry.js`. Its creation should reach the aggregate callback.

The verifier uses a small preload library to fix the order of the real filesystem operations. On the first attempt to watch `project`, the library creates `generated` and immediately calls the original `inotify_add_watch`. The binding, kernel watches, callback and directory contents are real. An edit in a separate directory confirms the watcher is ready before the verifier creates the target. A second control edit checks that the watcher is still delivering events after the three-second wait for the file.

| Observation | Merge base | PR head |
| --- | --- | --- |
| Kernel watches `generated` before `nested` is created | Yes | No |
| Target creation reaches the aggregate callback | Yes | No |
| Independent control edit reaches the callback | Yes | Yes |

The base installs a recursive watch and discovers `generated` during registration. The head installs a non-recursive watch on `project`. The earlier creation cannot produce an event for this watch. The initial scan for the missing dependency looks at `generated/nested`, which is still absent. This leaves no watch on `generated` to observe the next directory creation.

## Run on Linux

Use Node.js 22, a C compiler, and two GNU/Linux x64 bindings built from the exact commits below. Each binding must have a `.node` filename.

| Revision | Commit |
| --- | --- |
| Base | `1d8ceb9dff1fda8e7eb4e6dc3bfa82ce54c2460d` |
| Head | `2f5e717ca63efe03f21dbf9a7fd0814c461335e8` |

Build in separate Rspack worktrees and target directories, using the pinned toolchain in each checkout. Run the following commands in each worktree. They assume Cargo's default target directory and produce a binding at `target/debug/rspack.node`.

```sh
CARGO_TARGET_DIR="$PWD/target" CARGO_PROFILE_DEV_DEBUG=0 CARGO_INCREMENTAL=0 cargo build --locked -p rspack_node --jobs 16
cp target/debug/librspack_node.so target/debug/rspack.node
```

From the case directory, pass the two bindings in base, head order.

```sh
node verify.mjs /path/to/base/target/debug/rspack.node /path/to/head/target/debug/rspack.node
```

Verified on Linux 5.15.120 x86-64 with Node.js 22.22.3. The verifier prints the three observed values for each build and checks them against the table above.
