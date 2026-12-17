# A removed directory link keeps reporting changes after a real directory takes its place

On macOS with the default root analyzer and ordinary file limits, watch only `ctx` with `follow_symlinks: true`. The initial scan visits `ctx/pkg/old.js` through the directory symlink `ctx/pkg -> outside`.

1. Remove the symlink and wait for its context notification.
2. For the early control, call `pause()` and `watch()` with empty dependency changes while `ctx/pkg` is absent. For the late case, keep watching until after the replacement.
3. Create an ordinary directory at `ctx/pkg` and add `live.js`. Wait for both changes.
4. Pause and resume with empty dependency changes. Wait for 300 ms of quiet. Verify that `ctx/pkg` is a real directory and `ctx/pkg/old.js` does not exist.
5. Edit the unrelated `outside/old.js`. Check for a raw event for `ctx/pkg/old.js` and an aggregate for `ctx` over 1.5 seconds. Edit the new `live.js` as a positive control. Repeat steps 4 and 5.

The old package should no longer invalidate the context. The replacement remains active in every run.

| Revision | Early cleanup | Late cleanup |
| --- | --- | --- |
| Merge base | silent | silent |
| PR head | silent | raw and aggregate in both cycles |

This can happen when replacing a linked package with an ordinary checkout during a rebuild. Subsequent writes to the old checkout can keep triggering unnecessary rebuilds. No link is retargeted and the replacement contains no symlinks.

[The cleanup](https://github.com/web-infra-dev/rspack/blob/007b9abcf37f99c717a9f1d487b640040445a9a3/crates/rspack_watcher/src/disk_watcher.rs#L93-L101) calls unwatch with the logical path and discards its record even on failure. [notify 9.0.0 on macOS](https://github.com/notify-rs/notify/blob/7edda71990a9c7f05c3e5e64cf873e1f0652d858/notify/src/fsevent.rs#L655-L673) first canonicalizes the path. It looks up the original reported path only when canonicalization fails. The new directory exists, so cleanup looks up the new directory instead of the old target. A separate run with warning logs enabled reported `failed to unwatch directory symlink` with `No watch was found.` on the first late cleanup.

## Reproduce

Use two clean Rspack worktrees on macOS. Set `BASE` to the absolute path at `defa84945d38c42d490c5c5a1f1a22ed4e5299b6` and `HEAD_TREE` to the path at [#17499](https://github.com/web-infra-dev/rspack/pull/17499) commit `007b9abcf37f99c717a9f1d487b640040445a9a3`. Run from this directory.

```sh
set -eu
for tree in "$BASE" "$HEAD_TREE"; do
  mkdir -p "$tree/crates/rspack_watcher/examples"
  cp replace_link.rs "$tree/crates/rspack_watcher/examples/"
  (cd "$tree" && git rev-parse HEAD && CARGO_TARGET_DIR="$tree/target" CARGO_PROFILE_DEV_DEBUG=0 cargo build --locked -p rspack_watcher --example replace_link)
done
node verify.mjs "$BASE/target/debug/examples/replace_link" "$HEAD_TREE/target/debug/examples/replace_link"
```

Verified three times using the default macOS analyzer on macOS 27.0 arm64, Node.js 26.5.1 and rustc 1.102.0-nightly (8eb778d04 2026-11-12). The verifier asserts the observed difference. After a fix every cycle should report `old_raw=false old_aggregate=false live=true`.
