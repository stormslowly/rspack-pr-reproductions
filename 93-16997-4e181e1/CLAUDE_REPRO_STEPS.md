# Moving a watched directory away and back loses edits to the same inode

The CLI loader initially watches `workspace` as a context. In a subsequent build it also registers `workspace/generated/entry.txt` as a file dependency and an unresolved sibling dependency. This gives the baseline recursive coverage. The verifier moves `generated` aside and returns the same directory to the same location. Its inode stays identical. The watch filter returns false for every path and pauses the move event until the directory has returned, making the ordering reproducible. Symlink following is disabled and the fixture uses real directories.

| Observation | Merge base | Reviewed head |
| --- | --- | --- |
| Kernel watch on the restored directory after an independent rebuild | Present | Absent |
| Asset after a save to the retained source | v2 | v1 |
| Asset after a separate input changes | v2 | v2 |

Both trials per side agreed. Linux notify removes the watch on a moved-from path. When Rspack processes the event, it sees an existing directory and converts the removal to a change. The saved path, mode and inode still match, so the cached slot passes the reuse check even though the kernel registration is gone. [Move removal in notify 8.2.2](https://github.com/notify-rs/notify/blob/603674a8c7b7dfa396b2cc9925f75606a18bf295/notify/src/inotify.rs#L232-L243) · [Event classification](https://github.com/web-infra-dev/rspack/blob/4e181e10d5447f04ad098ab0241d3c61e2d39cff/crates/rspack_watcher/src/trigger.rs#L274-L282) · [Slot reuse](https://github.com/web-infra-dev/rspack/blob/4e181e10d5447f04ad098ab0241d3c61e2d39cff/crates/rspack_watcher/src/watch_event_source/state.rs#L425-L439)

An additional run restored the directory with two consecutive filesystem renames, without pausing the event filter. All three head trials lost the source edit and both base trials delivered it. The fixed-order verifier above also passed the comparison twice per revision.

## Run the comparison

Use the same Rspack CLI for both binaries. Build its JavaScript packages from a Rspack checkout at `af6c9858c63026e1de096a18545c843d1a075c6f` using `pnpm install --frozen-lockfile` and `pnpm run build:js`. From this case directory, run:

```sh
bash link.sh /absolute/path/to/rspack
gh run download 46626378335 -R web-infra-dev/rspack -n bindings-x86_64-unknown-linux-gnu -D ../base
gh run download 46709504430 -R web-infra-dev/rspack -n bindings-x86_64-unknown-linux-gnu -D ../head
node verify.mjs
```

The verifier selects and checks each CI binary with `NAPI_RS_NATIVE_LIBRARY_PATH` and runs `rspack build --watch` through npm.

The trials used Linux x86-64 (kernel 5.15.120, glibc 2.36) and Node.js 22.22.3. The CI Diff artifacts are built directly at the merge base and the reviewed head. The PR test merge `4cb1b5a3ce5e95acd4de4f77290f6981b1fe1dba` has parents `af6c9858c63026e1de096a18545c843d1a075c6f` and `4e181e10d5447f04ad098ab0241d3c61e2d39cff`, in that order. Its Git tree `f65eb9253b25cff9ffa03bcef0d8f3bab35b931d` is identical to the reviewed head. [CI build](https://github.com/web-infra-dev/rspack/actions/runs/46709504430/job/142864799581) · [Test merge](https://github.com/web-infra-dev/rspack/commit/4cb1b5a3ce5e95acd4de4f77290f6981b1fe1dba)

| Extracted Linux binding | Revision | SHA-256 |
| --- | --- | --- |
| [Merge base](https://github.com/web-infra-dev/rspack/actions/runs/46626378335/artifacts/15477065726) | `af6c9858c63026e1de096a18545c843d1a075c6f` | `57574fdb25d49396d15be30c38687dd73d21533a9d7e6a0717b1005cf5886e92` |
| [Reviewed head](https://github.com/web-infra-dev/rspack/actions/runs/46709504430/artifacts/15522910409) | `4e181e10d5447f04ad098ab0241d3c61e2d39cff` | `68aea6d82adb8b085c9d9efdc9debe105f74c69157a9f504dfce753564d1cb0e` |
