# Registering many directory links to the same target repeatedly copies its growing alias set

A directory context contains real symlinks to external package directories and uses `followSymlinks: true`. The distinct layout has one target per link. The common-target layout points every link at the same package directory. A missing sibling dependency gives the merge base recursive coverage. Timing begins at `NativeWatcher.watch()` and ends when the watcher reports a registration marker. Outside that interval, the verifier checks kernel coverage for every target and verifies that a real edit still invalidates the context.

| Links | Layout | Merge base, ms | Reviewed head, ms |
| --- | --- | --- | --- |
| 512 | One shared target | 29, 29 | 24, 26 |
| 2,048 | One shared target | 92, 90 | 119, 116 |
| 4,096 | One shared target | 171, 171 | 343, 338 |
| 4,096 | Distinct targets | 219, 200 | 196, 206 |
| 8,192 | One shared target | 322, 335 | 1,134, 1,148 |
| 8,192 | Distinct targets | 401, 401 | 391, 395 |

Run `LINK_COUNTS=8192 node verify.mjs` for the last two rows. The registration time with one shared target grew to 3.47 times the baseline at that size.

Incremental updates avoid revisiting unrelated slots. For a single slot that gains successive logical names, every new member still causes the entire current set to be cloned into the route map. Adding N names to the same target therefore copies on the order of N² names. [Per-directory synchronization](https://github.com/web-infra-dev/rspack/blob/a11bac675ed92c0dfe2f2db1e2256560944ca052/crates/rspack_watcher/src/watch_event_source/mod.rs#L278-L288) · [Copying the changed slot](https://github.com/web-infra-dev/rspack/blob/a11bac675ed92c0dfe2f2db1e2256560944ca052/crates/rspack_watcher/src/watch_event_source/state.rs#L253-L265)

An attribution check used two optimized local builds of this source with `DISABLE_PLUGIN=1`. One diagnostic build coalesced updates until final scan reconciliation and applied the dirty slot once. For the 4,096-link common-target input the exact source took 374 and 375 ms. The diagnostic took 137 and 136 ms. All runs covered the target and reported the subsequent edit.

## Run the comparison

From this case directory on Linux x86-64 with glibc and Node.js 22, run:

```sh
gh run download 46626378335 -R web-infra-dev/rspack -n bindings-x86_64-unknown-linux-gnu -D ../base
gh run download 46724377188 -R web-infra-dev/rspack -n bindings-x86_64-unknown-linux-gnu -D ../head
node verify.mjs
```

The verifier accepts absolute paths to the base and head bindings as its first two arguments. Each trial uses a fresh process and real filesystem operations.

The trials used Linux x86-64, kernel 5.15.120, glibc 2.36 and Node.js 22.22.3. CI Diff built both source revisions directly. GitHub's test merge `2e6bf44a935ac1f0d6031e3fc474dcf8cb8d75fa` has parents `af6c9858c63026e1de096a18545c843d1a075c6f` and `a11bac675ed92c0dfe2f2db1e2256560944ca052`. It shares Git tree `3c2d0d8410596405ba4f3995beeae40fe95b3958` with the head. [Reviewed CI build](https://github.com/web-infra-dev/rspack/actions/runs/46724377188/job/142918161850) · [Test merge](https://github.com/web-infra-dev/rspack/commit/2e6bf44a935ac1f0d6031e3fc474dcf8cb8d75fa)

| Extracted binding | Revision | SHA-256 |
| --- | --- | --- |
| [Merge base](https://github.com/web-infra-dev/rspack/actions/runs/46626378335/artifacts/15477065726) | `af6c9858c63026e1de096a18545c843d1a075c6f` | `57574fdb25d49396d15be30c38687dd73d21533a9d7e6a0717b1005cf5886e92` |
| [Reviewed head](https://github.com/web-infra-dev/rspack/actions/runs/46724377188/artifacts/15528191869) | `a11bac675ed92c0dfe2f2db1e2256560944ca052` | `6c9675710283bcacbf481a3adb583fe67c6246c41af00372f61f43d35332ca16` |
