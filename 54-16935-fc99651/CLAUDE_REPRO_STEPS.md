# Capturing a native watch snapshot looks up each registered path twice

The verifier registers 32,768 missing paths under 128 existing directories and waits for the initial scan to finish. It measures the synchronous `NativeWatcher.collectTimeInfoEntries()` call before the lazy JavaScript tables are read. Each run uses a new process and validates the snapshot contents outside the timed interval. Each measurement below is the median of 20 captures after five warmups.

| Binding | Process medians in execution order for that binding | Median |
| --- | --- | --- |
| Merge base | 12.12, 10.13, 11.49 ms | 11.49 ms |
| PR | 17.58, 17.89, 17.93 ms | 17.89 ms |

The same snapshot took 56% longer on the PR in this run. The baseline looks up a missing dependency's file record once. The new snapshot code first reads its timestamp and then looks up the same record again to distinguish a directory. Each lookup derives the parent path, interns it and looks up its directory watcher. The timings measure the whole snapshot. [Registered path loop](https://github.com/web-infra-dev/rspack/blob/fc99651e1ce898534e34d74bd1f4ec916ae22a06/crates/rspack_watcher/src/paths/time_info.rs#L358-L375) · [File record access](https://github.com/web-infra-dev/rspack/blob/fc99651e1ce898534e34d74bd1f4ec916ae22a06/crates/rspack_watcher/src/paths/time_info.rs#L126-L143)

## Repeat

Run from this case directory with Node.js 22.

```sh
gh run download 45994103736 -R web-infra-dev/rspack -n bindings-x86_64-unknown-linux-gnu -D base
gh run download 46216389490 -R web-infra-dev/rspack -n bindings-x86_64-unknown-linux-gnu -D head
node verify.mjs base/rspack.linux-x64-gnu.node head/rspack.linux-x64-gnu.node
```

## Compiler comparison

The existing [8,192-module TypeScript fixture](../39-16898-4581466/CLAUDE_REPRO_STEPS.md) was also run against these two bindings with the same built JavaScript core. The watch-related wrapper sources match the merge base. Each edit changed one leaf and the verifier checked the emitted bundle. Both runs of each version registered 8,322 present files and 33,029 missing paths.

| Timing | Base, run 1 | PR, run 1 | PR, run 2 | Base, run 2 |
| --- | ---: | ---: | ---: | ---: |
| Synchronous watch snapshot | 20.30 ms | 26.43 ms | 26.29 ms | 19.83 ms |
| Aggregate callback to watchRun | 56.08 ms | 64.69 ms | 67.25 ms | 58.52 ms |
| File edit to build callback | 155.95 ms | 165.26 ms | 170.79 ms | 165.63 ms |

The observed snapshot medians increased by about 6.3 ms. The full edit-to-callback ranges overlap. To repeat the compiler run, set `RSPACK_CORE` to an absolute path to the built `packages/rspack/dist/index.js` and run the following from this case directory.

```sh
node ../39-16898-4581466/verify.mjs base/rspack.linux-x64-gnu.node head/rspack.linux-x64-gnu.node
```

The comparison ran on Linux x86-64 with glibc and Node.js 22.22.3. The control artifact was built at merge base `15ba844c2da0d8ff0ebbcd0e54fe929b06ab3de2`. The reviewed head is `fc99651e1ce898534e34d74bd1f4ec916ae22a06`. Its CI binding was compiled from test merge `9c2d2de2bec6c738dcc0e3d903b74aa9eb48f1eb`, with parents `c7a73064f4d492c71157d807f027b162e1854411` and `fc99651e1ce898534e34d74bd1f4ec916ae22a06`. The watcher and its Node binding wrapper match the reviewed head. [Control build](https://github.com/web-infra-dev/rspack/actions/runs/45994103736/job/140489248131) · [Candidate build](https://github.com/web-infra-dev/rspack/actions/runs/46216389490/job/141207074158)
