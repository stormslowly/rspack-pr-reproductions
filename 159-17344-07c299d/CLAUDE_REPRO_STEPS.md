# Restoring a directory symlink loses a pending file subscription below the link

Subscribe to the missing file `project/linked-package/dist/entry.js` and a control file `project/signal.js`. The directory symlink `linked-package` points to an existing package whose `dist` directory exists. Move the symlink outside the project, wait for a control edit to be reported, and rename the same symlink back. The physical package and its `dist` directory stay in place throughout. Create `entry.js` through the restored link.

With a single watch registration and default symlink handling, the expected result is a change notification for the subscribed file. The script also checks the physical directory's kernel watch through `/proc/self/fdinfo` and edits the control file again at the end.

## Results on Linux

| Implementation | Watch on dist after restoring the link | File creation reported | Final control edit reported |
| --- | --- | --- | --- |
| Watchpack 2.6.4 | Yes | Yes | Yes |
| Rspack base `1d8ceb9` | Yes | Yes | Yes |
| Rspack PR head `07c299d` | No | No | Yes |

On head, moving the symlink causes the watcher to unwatch paths beneath its logical name. The restored directory symlink skips recovery of file subscriptions in the reappeared subtree. [Eviction](https://github.com/web-infra-dev/rspack/blob/07c299d51b1879951ba9818c60a1a241c9415529/crates/rspack_watcher/src/disk_watcher.rs#L179-L194), [recovery](https://github.com/web-infra-dev/rspack/blob/07c299d51b1879951ba9818c60a1a241c9415529/crates/rspack_watcher/src/events/mod.rs#L148-L157)

## Reproduce

Run on Linux x86-64 with Node.js 22, Cargo, and Rspack's pinned Rust toolchain. From the case directory, install the reference implementation. Build each binding in a separate, clean worktree of Rspack, using a separate target directory for each revision.

```sh
npm install --no-save --package-lock=false --ignore-scripts watchpack@2.6.4
git -C "$RSPACK_REPO" worktree add --detach /tmp/rspack-base-159 1d8ceb9dff1fda8e7eb4e6dc3bfa82ce54c2460d
git -C "$RSPACK_REPO" worktree add --detach /tmp/rspack-head-159 07c299d51b1879951ba9818c60a1a241c9415529
for side in base head; do
  (
    cd "/tmp/rspack-$side-159" &&
    CARGO_TARGET_DIR="$PWD/target" CARGO_PROFILE_DEV_DEBUG=0 CARGO_INCREMENTAL=0 cargo build --locked -p rspack_node --jobs 16 &&
    cp target/debug/librspack_node.so rspack.node
  ) || exit 1
done
env -u WATCHPACK_POLLING node verify.mjs /tmp/rspack-base-159/rspack.node /tmp/rspack-head-159/rspack.node
```

The verifier starts a fresh Node process per implementation and checks all three outcomes. Validated on Node.js 22.16.0 and Linux 5.15.120 with bindings built from the exact commits above.
