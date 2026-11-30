# Withdrawing resolver misses under a retained context calls the JS ignore predicate for each path and parent

Watch a templates context containing 32 existing subdirectories and one existing input. Register 256 or 4,096 missing resolver candidates spread across those subdirectories. In the next watch cycle, withdraw the candidates while retaining the templates context and the existing input. A newly registered readiness file signals that the update has been applied. The verifier checks that all missing entries have gone and that the retained input still has its original timestamp.

Each timed interval starts immediately before the second native `watch()` call and ends when the watcher delivers the readiness file's aggregate callback. Initial registration and snapshot reads are outside the interval. The aggregate timeout is 5 ms. When enabled, the JS predicate accepts every path. Counters distinguish calls on removed candidates and on their parent directories.

| Candidates and options | Base time (ms) | PR time (ms) | Relevant JS calls on base / PR |
| --- | --- | --- | --- |
| 256, counted predicate | 8.11, 8.46, 8.57 | 15.90, 16.24, 16.26 | 0 / 512 |
| 4,096, counted predicate | 14.84, 14.32, 14.59 | 143.98, 158.17, 141.21 | 0 / 8,192 |
| 4,096, plain `() => false` without counters | 14.62 | 134.57 | Uninstrumented |
| 4,096, no predicate | 15.90 | 27.46 | 0 / 0 |
| 4,096, counted predicate with no parent context | 17.92 | 21.31 | 0 / 0 |

Each timing comes from a fresh Node process. The counted runs use base, PR, PR, base, base, PR order. The other rows are single-run controls. On the large counted fixture the PR calls JS 4,096 times for candidates and 4,096 times for the same 32 parent directories.

[The removal loop](https://github.com/web-infra-dev/rspack/blob/ffd8e69671fe27f44472eb1e83d1473cef240f16/crates/rspack_watcher/src/paths.rs#L498-L508) awaits [the context coverage check before clearing each file record](https://github.com/web-infra-dev/rspack/blob/ffd8e69671fe27f44472eb1e83d1473cef240f16/crates/rspack_watcher/src/paths.rs#L522-L534), including resolver misses that never acquired a timestamp. [The coverage check](https://github.com/web-infra-dev/rspack/blob/ffd8e69671fe27f44472eb1e83d1473cef240f16/crates/rspack_watcher/src/paths/entries.rs#L48-L64) filters every intermediate and the candidate again. The base makes no JS ignore calls on those paths during withdrawal.

## Run

Run in this directory with the two CI bindings. The verifier invokes the actual native watcher and its asynchronous Node callbacks.

```sh
gh run download 46391423153 -R web-infra-dev/rspack -n bindings-x86_64-unknown-linux-gnu -D base
gh run download 46393164296 -R web-infra-dev/rspack -n bindings-x86_64-unknown-linux-gnu -D head
node verify.mjs
```

The experiments use Linux x86-64, Node.js 22.22.3 and the Linux glibc CI artifacts. The reviewed base and head are `2a97a1086a5bd8e9cabe2ff2fcd35d43bbb1ea67` and `ffd8e69671fe27f44472eb1e83d1473cef240f16`. The [difference between the two CI builds](https://github.com/web-infra-dev/rspack/compare/c275bee7f6048bb85f249867f6dc19c7bdf6cd60...492c3f1d94cdefe4fc162d14b01e5903fa212f3c) contains the eight watcher source files from this PR. Both test merges include the same additional upstream CSS and stats changes.

| Binding | Commit checked out by CI | Parents, in order | Extracted binding SHA-256 |
| --- | --- | --- | --- |
| [Base](https://github.com/web-infra-dev/rspack/actions/runs/46391423153/artifacts/15365305549) | `c275bee7f6048bb85f249867f6dc19c7bdf6cd60` | `b6b5d553209331cc679a917806387e826a6b7e39`, `2a97a1086a5bd8e9cabe2ff2fcd35d43bbb1ea67` | `e43719d44dddc333b9b8ac34cd1dcf2609822f2f10211a6511cee2ceba221e43` |
| [PR](https://github.com/web-infra-dev/rspack/actions/runs/46393164296/artifacts/15365632586) | `492c3f1d94cdefe4fc162d14b01e5903fa212f3c` | `c275bee7f6048bb85f249867f6dc19c7bdf6cd60`, `ffd8e69671fe27f44472eb1e83d1473cef240f16` | `d81c77694c5d5b9216750c2fb0818efcc3fc9898e9be1e5f412884974e423dbe` |
