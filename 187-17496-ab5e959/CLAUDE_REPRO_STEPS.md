# An unreachable directory symlink adds an unrelated directory to the snapshot and reports its edits

With `follow_symlinks: true`, subscribe only to the directory symlink `current -> A`. A and B each contain generated.js. Replace current atomically with a symlink whose literal target is `missing/../B`. The directory missing does not exist, so the OS cannot traverse the path. Wait for the switch notification and check the file snapshot. Edit B/generated.js and allow two seconds for an aggregate callback. The probe checks that current is still dangling before and after the edit.

| Revision | B/generated.js in snapshot | Edit B reports current |
| --- | --- | --- |
| Merge base | no | no |
| PR head | yes | yes |

The comparison concerns newly subscribed B. The base retains A and never scans B. The PR [resolves the link](https://github.com/web-infra-dev/rspack/blob/ab5e9590211ac987d790a8dc4b774d6f60d023bd/crates/rspack_watcher/src/subscriptions/update.rs#L124) and [attaches the result](https://github.com/web-infra-dev/rspack/blob/ab5e9590211ac987d790a8dc4b774d6f60d023bd/crates/rspack_watcher/src/subscriptions/update.rs#L134) even when collapsing the parent segment skipped a missing component. A generated relative link through a removed build directory can therefore trigger rebuilds for edits in an unreachable tree.

## Repeat

Verified three times on Linux x86_64 5.15.120 with Node.js 22.16.0 and rustc 1.102.0-nightly (8eb778d04 2026-11-12). The example uses the Rust watcher directly with real OS events.

Run from this directory. Set `BASE` to the absolute path of a Rspack worktree at `defa84945d38c42d490c5c5a1f1a22ed4e5299b6`. Set `HEAD_TREE` to a separate worktree at [#17496](https://github.com/web-infra-dev/rspack/pull/17496) commit `ab5e9590211ac987d790a8dc4b774d6f60d023bd`.

```sh
set -eu
example=missing_parent
for tree in "$BASE" "$HEAD_TREE"; do
  mkdir -p "$tree/crates/rspack_watcher/examples"
  cp "$example.rs" "$tree/crates/rspack_watcher/examples/"
  (cd "$tree" && git rev-parse HEAD && CARGO_TARGET_DIR="$tree/target" CARGO_PROFILE_DEV_DEBUG=0 cargo build --locked -q -p rspack_watcher --example "$example")
done
node verify.mjs "$BASE/target/debug/examples/$example" "$HEAD_TREE/target/debug/examples/$example"
```

The verifier checks the recorded regression. After a fix, check the observations against the expected behavior above.
