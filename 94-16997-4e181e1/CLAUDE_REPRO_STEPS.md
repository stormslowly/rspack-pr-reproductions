# Directory aliases rebuild the routing table repeatedly during initial registration

Register one context with `followSymlinks` enabled. Every entry is a directory symlink to a target outside the context. The two layouts contain exactly the same number of names. The distinct layout has one target per link. In the shared layout each pair points to the same target. A missing dependency gives the baseline recursive coverage in both layouts.

Time starts at `NativeWatcher.watch()` and ends at the aggregate callback for a fresh marker file. After timing, the verifier checks all physical targets are in the kernel watch table and saves a file through the last real target. Both builds report the context change in both layouts.

| Symlink count | Target layout | Merge base, ms | Reviewed head, ms |
| --- | --- | --- | --- |
| 1,024 | 512 shared targets | 52, 54 | 59, 61 |
| 4,096 | 2,048 shared targets | 194, 196 | 392, 394 |
| 8,192 | 4,096 shared targets | 377, 395 | 1,345, 1,345 |
| 8,192 | 8,192 distinct targets | 397, 383 | 399, 395 |

With shared targets, the second alias dirties the routing table. Installing one directory before its scan calls `sync_from`, which clears the table and copies all the aliased slots accumulated so far. A growing series of distinct alias groups therefore incurs quadratic copying. [Registering a scanned directory](https://github.com/web-infra-dev/rspack/blob/4e181e10d5447f04ad098ab0241d3c61e2d39cff/crates/rspack_watcher/src/paths/scan.rs#L124-L131) · [Rebuilding alias routes](https://github.com/web-infra-dev/rspack/blob/4e181e10d5447f04ad098ab0241d3c61e2d39cff/crates/rspack_watcher/src/watch_event_source/state.rs#L226-L238)

An attribution run used two otherwise identical local builds with the optimized CI profile. The diagnostic build deferred the route-map rebuild from each scanned directory to the existing final reconciliation. The fixture makes its first target edit after registration. For 4,096 shared targets, the exact source took 1,428 and 1,422 ms. The diagnostic build took 402 and 394 ms. Both covered all 4,096 target directories and reported the save.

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
