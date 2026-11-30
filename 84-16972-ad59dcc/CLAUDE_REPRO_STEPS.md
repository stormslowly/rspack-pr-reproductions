# The nested-context withdrawal test can pass a watcher that retains a deleted template

The regression test in PR #16972 registers an outer directory and a nested context, then waits until the initial snapshot lists the template and its directory. It moves their intermediate parent and withdraws the nested subscription. The expected snapshot contains neither the deleted template nor its nested directory.

The historical watcher `ffd8e69` can keep both entries after withdrawal and emit a stale manifest. The new test sometimes passes on that watcher. In a diagnostic run, a pending initial-scan `Change` for `docs/views` reached the event processor after the rename. The path was then absent. The processor converted the change to a removal and swept the subtree before the assertion. The test could see an empty snapshot even though the faulty withdrawal code was still in use. [Reviewed rename](https://github.com/web-infra-dev/rspack/blob/ad59dcca72343388f07b3f771b36d3a0ec43b90b/crates/rspack_watcher_testing/tests/watch_regression_contracts.rs#L202) · [Historical event handling](https://github.com/web-infra-dev/rspack/blob/ffd8e69671fe27f44472eb1e83d1473cef240f16/crates/rspack_watcher/src/trigger.rs#L281-L299) · [Original compiler reproduction](../76-16947-ffd8e69)

## Observed on Linux

Each trial starts a fresh test process and runs the selected Rust test, including its ordinary and symlink layouts. A control adds a real marker file under the retained outer context after the initial snapshot. It waits for the marker's callback before moving `docs`. Both versions use the original withdrawal assertions. These counts come from uninstrumented watcher code.

| Watcher | Reviewed test | Same test with marker |
| --- | --- | --- |
| Merge base `77e9e3b` | 15/15 passed | 15/15 passed |
| Reviewed head `ad59dcc` | 15/15 passed | 15/15 passed |
| Known regression `ffd8e69` | **15 false passes** and 85 detected stale entries | **100/100 detected stale entries** |

The precise counts depend on scheduling. A separate run of the unchanged test on the historical watcher saw 14 false passes in 50 trials.

## Run

Use Linux x86-64, Node.js 22 or newer, Git, tar and the Rust toolchain pinned by Rspack. The Rspack clone must contain the three commits below. When a PR branch is unavailable locally, fetch its commit by SHA. The verifier extracts temporary source trees, compiles the exact reviewed test and its marker control, and runs the real filesystem operations.

```sh
git -C /path/to/rspack fetch origin ad59dcca72343388f07b3f771b36d3a0ec43b90b ffd8e69671fe27f44472eb1e83d1473cef240f16
node verify.mjs /path/to/rspack
```

| Input | Git object |
| --- | --- |
| Merge base | `77e9e3b8fc5355ed64a3841747a6d73c84520f76` |
| Reviewed head | `ad59dcca72343388f07b3f771b36d3a0ec43b90b` |
| Exact reviewed test blob | `08a715f9081ba5ac4a14ba02ed367025a896fc0a` |
| Historical faulty watcher from PR #16947 | `ffd8e69671fe27f44472eb1e83d1473cef240f16` |

The direct source builds above are independent of the green PR check. The PR test merge `abd94df1f56c506bae0dc2063f77de7eba7ae0bd` has parents `77e9e3b8fc5355ed64a3841747a6d73c84520f76` and `ad59dcca72343388f07b3f771b36d3a0ec43b90b`. [Linux watcher CI](https://github.com/web-infra-dev/rspack/actions/runs/46473943673/job/142043291113)
