# A disk marker can arrive before the explicit-directory scan reports its change

The test for moving `docs` while withdrawing the nested context `docs/views` now waits for a real marker-file callback before the rename. This addresses the ordinary scheduling failure from [case 84](../84-16972-ad59dcc). A separate producer still has a way to clear the subtree on behalf of the faulty withdrawal code.

The initial context walk queues its discoveries directly. The explicit-directory scanner runs a Tokio task and sends its batch to a separate forwarding thread. Receiving the disk marker acknowledges events already in the main queue. The batch for the newly registered `views` directory can be forwarded later. Once `docs` has moved, the processor sees that `views` is absent and converts the delayed change into a removal that clears its entries. [Marker before the rename](https://github.com/web-infra-dev/rspack/blob/1954e50384c4d11472f996b5f70304898681be50/crates/rspack_watcher_testing/tests/watch_regression_contracts.rs#L217) · [Explicit-directory scanner](https://github.com/web-infra-dev/rspack/blob/1954e50384c4d11472f996b5f70304898681be50/crates/rspack_watcher/src/scanner.rs#L83-L97) · [Batch forwarding](https://github.com/web-infra-dev/rspack/blob/1954e50384c4d11472f996b5f70304898681be50/crates/rspack_watcher/src/trigger.rs#L215-L225)

## Observed on Linux

The verifier compiles the reviewed Rust test and a control against three unchanged watcher revisions. Each trial runs both filesystem layouts in the original named test, in a fresh process, unless an assertion fails on the first layout. To exercise another scheduling order, `strace` delays `rename` returns by 5 ms and the fourth `futex` return per tracee by 2 ms. Each syscall actually executes and keeps its original result.

| Watcher and schedule | Reviewed disk marker | Control confirming directory backfill |
| --- | --- | --- |
| Merge base, delayed | 15/15 passed | 15/15 passed |
| Reviewed head, delayed | 15/15 passed | 15/15 passed |
| Known-bad watcher, ordinary | 40/40 detected stale entries | 40/40 detected stale entries |
| Known-bad watcher, delayed | **38 false passes**, 112 detected stale entries | **150/150 detected stale entries** |

The control keeps the disk marker and adds an independently registered empty readiness directory outside both contexts. It gives the other explicit directories old mtimes. Only the readiness directory qualifies for a directory change from the explicit scanner. Waiting for that callback before the rename confirms the scanner has checked the original directories and forwarded the relevant batch. The same stale-entry assertions run in both tests.

A separate diagnostic run tagged the producer of each scan event. In a full false pass, the late `Change` for `docs/views` came from the directory backfill in both the ordinary-directory and directory-symlink layouts. The old paths were already absent and both snapshots were clean. The results in the table use unmodified watcher implementations. Counts vary with scheduling. They measure this regression test's ability to detect [the historical stale-manifest bug](../76-16947-ffd8e69).

## Run

Use an x86-64 Linux environment with Git, tar, Node.js, the Rust toolchain pinned by Rspack, and a version of strace supporting syscall-exit delays. The recorded run used Linux 5.15.120, Node.js 22.16.0, Rust nightly `8eb778d04` and strace 6.1. The verifier builds two targeted integration-test executables per revision in temporary source trees.

```sh
git -C /path/to/rspack fetch origin 1954e50384c4d11472f996b5f70304898681be50 ffd8e69671fe27f44472eb1e83d1473cef240f16
node verify.mjs /path/to/rspack
```

| Source | Git object |
| --- | --- |
| Merge base | `77e9e3b8fc5355ed64a3841747a6d73c84520f76` |
| Reviewed head | `1954e50384c4d11472f996b5f70304898681be50` |
| Exact reviewed test blob | `a864c2b334ae2b3d390050793115d455d1aea833` |
| Historical watcher | `ffd8e69671fe27f44472eb1e83d1473cef240f16` |

GitHub's PR test merge is `c5e04f870d30424fa40e49b6a91c8a5ae8c351e9` with parents `77e9e3b8fc5355ed64a3841747a6d73c84520f76` and `1954e50384c4d11472f996b5f70304898681be50`. The verifier builds the source revisions listed above directly. [Linux watcher CI](https://github.com/web-infra-dev/rspack/actions/runs/46481572068/job/142070351400)
