# A parent scan can make the removal-time test pass after the watcher resets the timestamp

The test for expanding a child context to its parent must reject a watcher that clears the child's last observed removal time. The historical watcher in `59c70ba` does exactly that. Running the reviewed test by itself in fresh processes sometimes reports success on that revision. This affects the reliability of the regression test in #16958. [Reviewed fixture](https://github.com/web-infra-dev/rspack/blob/a75c2bf2c27de9d69d802497f73c5c287712e78e/crates/rspack_watcher_testing/tests/time_info_contracts.rs#L585-L595) · [Original compiler regression](../72-16947-59c70ba/CLAUDE_REPRO_STEPS.md)

## Run

On Linux, from this case directory, use an Rspack clone containing the three source commits below. The recorded run used x86-64 Linux, ext4, Node.js 22.22.3, and Rspack's pinned Rust nightly-2026-11-13. The verifier uses Git, tar, Cargo, and a temporary build directory beneath the current working directory.

```sh
node verify.mjs /path/to/rspack
```

If the clone is missing one of the PR revisions, fetch it first.

```sh
git -C /path/to/rspack fetch origin a75c2bf2c27de9d69d802497f73c5c287712e78e 59c70baeb287ea48ad5b8dc6fa23e1ca085f3ae8
```

The verifier builds the real watcher from each revision, compiles the exact reviewed test and a one-line fixture control, and runs the selected test once per process. The control adds 123 ms to the initial `item.txt` mtime. Each filesystem event and both watch registrations run normally. Exact counts depend on filesystem timestamps and scheduling.

| Watcher | Expected from a reliable test | Reviewed test | Control with fractional mtime |
| --- | --- | --- | --- |
| Merge base `44b3bfd` | Pass | 12 passes | 12 passes |
| Reviewed head `a75c2bf` | Pass | 12 passes | 12 passes |
| Historical regression `59c70ba` | Catch the reset on every run | **7 false passes**, 153 caught resets | **160 caught resets** |

A separate focused run saw 8 false passes in 160 attempts, and the fractional-mtime control caught all 160 resets. When running all five reviewed tests together on the historical implementation, this particular test caught the reset in all 50 observed runs.

## Why the assertion can pass

The whole-second mtime leaves the watcher free to infer a 100 ms timestamp accuracy from the directory. On one false pass, the child was 84 ms old when the parent watch began. The parent's first scan classified the child as newly changed. Processing that scan event wrote a fresh time after the old implementation had reset the child's time. The test accepts any time at least as recent as the removal. [Accuracy inference](https://github.com/web-infra-dev/rspack/blob/59c70baeb287ea48ad5b8dc6fa23e1ca085f3ae8/crates/rspack_watcher/src/time.rs#L24-L50) · [Initial scan](https://github.com/web-infra-dev/rspack/blob/59c70baeb287ea48ad5b8dc6fa23e1ca085f3ae8/crates/rspack_watcher/src/paths/scan.rs#L72-L95) · [Assertion](https://github.com/web-infra-dev/rspack/blob/a75c2bf2c27de9d69d802497f73c5c287712e78e/crates/rspack_watcher_testing/tests/time_info_contracts.rs#L659-L673)

In a separate diagnostic build, both the injected and native leaf removal were processed at `1796044313961`. Unsubscribing the child then reset that value to zero. The parent began watching at `1796044313984` and the scan reported a child change at `1796044313985`. The focused test passed. In a failing trial the inferred accuracy was 10 ms, the scan classified the child as unchanged, and the assertion reported a child safe time of zero. The table above comes from the uninstrumented watcher.

## Source revisions

- The reviewed test comes from `a75c2bf2c27de9d69d802497f73c5c287712e78e`, file blob `68c97794d3c57ea640dec87d7d87a94a87efc278`. The test-only PR's merge base is `44b3bfd386c9f037c6d67b45f769a36aa32aebf7`. The Linux PR job checked out the separate CI merge `b99392565a4714106b4527183ebc5f611b124e82`, with parents `b6b5d553209331cc679a917806387e826a6b7e39` and the reviewed head, in that order. [PR watcher job](https://github.com/web-infra-dev/rspack/actions/runs/46423962860/job/141866375284)
- The historical watcher is `59c70baeb287ea48ad5b8dc6fa23e1ca085f3ae8`. Its CI merge `a0ec70bf9d6fa16205a794aecd770c76f1a664e3` has parents `2b7925673c1b19fc17f13426b03e098a05b7236d` and the historical watcher revision, in that order. [Historical reset](https://github.com/web-infra-dev/rspack/blob/59c70baeb287ea48ad5b8dc6fa23e1ca085f3ae8/crates/rspack_watcher/src/watcher_manager.rs#L149-L157)
