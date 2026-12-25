# Unrelated watched directories slow down ordinary file notifications

[Rspack PR #18134](https://github.com/web-infra-dev/rspack/pull/18134)

Watch one active directory plus 0, 1,024 or 4,096 idle sibling directories with FsWatcher defaults and no ignore function. After registration, create 256 unique JS files in the active directory. Measure from the first write until one raw change for each path has been received. No directories change identity. The driver prints pairs of write time and total time in microseconds. It discards one warmup burst and takes the median of three further bursts.

| Idle directories | Merge base (ms) | PR head (ms) |
| ---: | ---: | ---: |
| 0 | 6.124 | 5.970 |
| 1,024 | 6.977 | 106.696 |
| 4,096 | 5.784 | 441.688 |

The expected behavior is roughly stable delivery time for this fixed workload. At 4,096 idle directories, writes alone took about 5–6 ms on both versions. The verifier checks for a slowdown above 2x at that size. Absolute timings vary by host. The dev profile sets opt-level 3 for rspack_watcher, rspack_paths, camino, slotmap, notify and tokio. This measures native watcher delivery, not a full release build or compilation latency.

[Two directory searches](https://github.com/web-infra-dev/rspack/blob/4d81a7e1338f04ae31204aed98d2c2f59ba45027/crates/rspack_watcher/src/graph/dir_lifecycle.rs#L76-L88) each walk every watched directory when the event path is an ordinary file. This runs on the actor before stat coalescing and even before the initial sibling filter.

## Reproduce

Tested with Linux 5.15.120 x86_64, Node.js 22.16.0, rustc 1.102.0-nightly (8eb778d04, nightly-2026-11-13) and notify 9.0.0. Run from this case directory with both commits available in the Rspack clone. Use separate target directories. Skip the two worktree creation commands when reusing these checkouts. The driver asserts the observed regression.

```sh
repo="$HOME/git/rspack"
base="$repo/.codex/worktrees/rv18134e-base"
head="$repo/.codex/worktrees/rv18134e-head"
git -C "$repo" worktree add --detach "$base" cec0a758bc22413325d421a08fc24073d596011d
git -C "$repo" worktree add --detach "$head" 4d81a7e1338f04ae31204aed98d2c2f59ba45027
node verify.mjs "$base" "$head"
```
