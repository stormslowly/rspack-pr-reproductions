# Catch-up scan of re-armed descendants uses `initial = true` and emits spurious directory changes on Linux

A Linux `FsWatcher` watches an existing context directory `root/src` (`directories`) alongside a deep missing path `root/absent/deep/x.js` (`missing`, which places a recursive watch on `root`). After a legitimate edit in `root/src` is delivered and consumed, the next `watch()` cycle drops `root/absent/deep/x.js` without modifying anything on disk.

Because nothing changed on disk after the previous batch, the second `watch()` cycle should stay quiet (`NONE`). On the merge base, no event is emitted (`NONE`). On the PR head, the second `watch()` cycle immediately delivers a spurious change for `root/src` (`SPURIOUS: .../src`). Two consecutive runs produced the same result.

Removing the recursive watch on `root` puts `root/src` into `recheck` in [`DiskWatcher::watch`](https://github.com/web-infra-dev/rspack/blob/b7e4ca1af4c94dc78dc030f666ccb9ff440b4846/crates/rspack_watcher/src/disk_watcher.rs#L160-L240), and [`FsWatcherInner::prepare_watch`](https://github.com/web-infra-dev/rspack/blob/b7e4ca1af4c94dc78dc030f666ccb9ff440b4846/crates/rspack_watcher/src/lib.rs#L535-L536) appends `recheck` to `delta.dirs_to_scan`, which [`FsWatcherInner::watch`](https://github.com/web-infra-dev/rspack/blob/b7e4ca1af4c94dc78dc030f666ccb9ff440b4846/crates/rspack_watcher/src/lib.rs#L486-L496) scans with `initial = true`. `scan_watched_directory` compares `src`'s mtime against its original registration `min_directory_start_time` and re-emits `Change` for `src`. The same `initial = true` flag also causes `apply_scan_file` to skip reporting edits to already-recorded files (`had_old && initial` evaluates to `false`).

## Reproduce

Run in Bash from this case directory on Linux using two clean Rspack worktrees at the revisions below with separate Cargo target directories. Set `BASE` and `HEAD_TREE` to the respective absolute worktree paths.

| Worktree | Revision |
| --- | --- |
| Merge base | `1d8ceb9dff1fda8e7eb4e6dc3bfa82ce54c2460d` |
| PR head | `b7e4ca1af4c94dc78dc030f666ccb9ff440b4846` |

```bash
case_dir="$PWD"
for tree in "$BASE" "$HEAD_TREE"; do
  (
    set -e
    cd "$tree"
    mkdir -p crates/rspack_watcher_testing/examples
    cp "$case_dir/recheck_spurious_change.rs" crates/rspack_watcher_testing/examples/
    CARGO_TARGET_DIR="$tree/target" cargo build --locked -p rspack_watcher_testing --example recheck_spurious_change
  ) || exit 1
done
node verify.mjs "$BASE/target/debug/examples/recheck_spurious_change" "$HEAD_TREE/target/debug/examples/recheck_spurious_change"
```

Verified on x86_64 Linux `5.15.120.bsk.3-amd64`, Node.js `v22.16.0`, and `rustc 1.97.1 (8bab26f4f 2026-07-14)` (the repository's pinned toolchain). The example calls `rspack_watcher::FsWatcher` directly and requires no Node binding.

## Verified on `c4d2f25798`

Re-verified against PR #17360 head `c4d2f257989e85af39c87084538a6a60f235a7b8` vs merge base `1d8ceb9dff1fda8e7eb4e6dc3bfa82ce54c2460d` on x86_64 Linux `5.15.120.bsk.3-amd64`, Node.js `v22.16.0`, `rustc 1.97.1 (8bab26f4f 2026-07-14)`. Two consecutive runs reproduced identically:

- Merge base (`1d8ceb9dff`): `base: NONE`
- PR head (`c4d2f25798`): `head: SPURIOUS: /tmp/rspack-recheck-spurious-.../head/src`

## Rechecked on 27e79d6

Merge base `1d8ceb9dff1fda8e7eb4e6dc3bfa82ce54c2460d` and PR head `27e79d6172e5b5a5cf5b18685b17cd3d55389519` were built in separate worktrees on Linux with rustc 1.102.0-nightly (8eb778d04). Three invocations of verify.mjs returned NONE on the base and SPURIOUS for the unchanged src directory on the head. The catch-up scan is queued at [lib.rs line 552](https://github.com/web-infra-dev/rspack/blob/27e79d6172e5b5a5cf5b18685b17cd3d55389519/crates/rspack_watcher/src/lib.rs#L552).

## Verified on 27e79d6172

Re-verified on `devbox-pro` (Linux `5.15.120.bsk.3-amd64` x86_64, `rustc 1.97.1`, Node `v22.16.0`) comparing merge base `1d8ceb9dff1fda8e7eb4e6dc3bfa82ce54c2460d` vs PR #17360 head `27e79d6172e5b5a5cf5b18685b17cd3d55389519` (2 consecutive runs):

```text
Run 1:
base: NONE
head: SPURIOUS: /tmp/rspack-recheck-spurious-2gTpig/head/src

Run 2:
base: NONE
head: SPURIOUS: /tmp/rspack-recheck-spurious-1qjjVy/head/src
```
