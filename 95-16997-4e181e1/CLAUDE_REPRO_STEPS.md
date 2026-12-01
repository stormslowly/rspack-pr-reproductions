# Unrelated file removals delay delivery of an existing source watch

Register 8,192 existing sources in separate directories and a retained file in the generated-output directory. There are no context subscriptions, directory symlinks or missing dependencies. Wait for registration, time an isolated edit, delete 1,024 ordinary temporary files in the output directory, and save an independently registered source. The temporary files are not dependencies. Both builds report both source edits.

The post-cleanup timer starts after the last unlink returns. Fixture creation, registration and the unlink calls themselves are outside that timer. The same watcher remains active throughout.

| Registered source directories | Operation | Merge base, ms | Reviewed head, ms |
| --- | --- | --- | --- |
| 1,024 | Save after deleting 1,024 temporary files | 5, 6 | 12, 8 |
| 8,192 | Isolated save | 6, 6 | 6, 6 |
| 8,192 | Unlink the 1,024 temporary files | 11, 15 | 11, 11 |
| 8,192 | Save after deleting those files | 7, 5 | 101, 95 |
| 16,384 | Save after deleting 2,048 temporary files | 6, 6 | 458, 437 |

Run `REGISTERED_DIRS=16384 REMOVED_FILES=2048 node verify.mjs` to repeat the last row. The 2,048 unlink calls took 22 ms on both builds in both trials.

The event filter processes removals before the subsequent source edit. Each removal calls `remove_context_subdirs`, which sweeps all logical references and physical-watch slots even when the context-subdirectory set is empty. [Removal handling](https://github.com/web-infra-dev/rspack/blob/4e181e10d5447f04ad098ab0241d3c61e2d39cff/crates/rspack_watcher/src/trigger.rs#L360-L367) · [Unconditional cleanup](https://github.com/web-infra-dev/rspack/blob/4e181e10d5447f04ad098ab0241d3c61e2d39cff/crates/rspack_watcher/src/watch_event_source/mod.rs#L731-L750) · [Scans of the watch tables](https://github.com/web-infra-dev/rspack/blob/4e181e10d5447f04ad098ab0241d3c61e2d39cff/crates/rspack_watcher/src/watch_event_source/state.rs#L685-L706)

A local attribution run used the same optimized CI profile for both binaries. The diagnostic build returned immediately from context-subdirectory cleanup when that set was empty. With 8,192 source directories and 1,024 removals, the exact source delivered the edit in 105 and 98 ms. The diagnostic build delivered it in 6 ms twice. Its context-scan optimization was inactive in this file-only fixture.

## Run the comparison

From this case directory, download the CI artifacts and run the verifier:

```sh
gh run download 46626378335 -R web-infra-dev/rspack -n bindings-x86_64-unknown-linux-gnu -D ../base
gh run download 46709504430 -R web-infra-dev/rspack -n bindings-x86_64-unknown-linux-gnu -D ../head
node verify.mjs
```

To reuse extracted artifacts, pass the absolute paths of the base and head `.node` files as the first and second arguments. Each trial runs in a fresh Node process.

The trials used Linux x86-64 (kernel 5.15.120, glibc 2.36) and Node.js 22.22.3. The CI Diff artifacts are built directly at the merge base and the reviewed head. The PR test merge `4cb1b5a3ce5e95acd4de4f77290f6981b1fe1dba` has parents `af6c9858c63026e1de096a18545c843d1a075c6f` and `4e181e10d5447f04ad098ab0241d3c61e2d39cff`, in that order. Its Git tree `f65eb9253b25cff9ffa03bcef0d8f3bab35b931d` is identical to the reviewed head. [CI build](https://github.com/web-infra-dev/rspack/actions/runs/46709504430/job/142864799581) · [Test merge](https://github.com/web-infra-dev/rspack/commit/4cb1b5a3ce5e95acd4de4f77290f6981b1fe1dba)

| Extracted Linux binding | Revision | SHA-256 |
| --- | --- | --- |
| [Merge base](https://github.com/web-infra-dev/rspack/actions/runs/46626378335/artifacts/15477065726) | `af6c9858c63026e1de096a18545c843d1a075c6f` | `57574fdb25d49396d15be30c38687dd73d21533a9d7e6a0717b1005cf5886e92` |
| [Reviewed head](https://github.com/web-infra-dev/rspack/actions/runs/46709504430/artifacts/15522910409) | `4e181e10d5447f04ad098ab0241d3c61e2d39cff` | `68aea6d82adb8b085c9d9efdc9debe105f74c69157a9f504dfce753564d1cb0e` |
