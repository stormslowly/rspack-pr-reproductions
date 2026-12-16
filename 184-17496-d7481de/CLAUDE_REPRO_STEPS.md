# Switching back to a missing directory loses its recovery and keeps the previous directory active

With `follow_symlinks: true`, watch only the directory symlink `current -> A`. Both A and B start with a generated.js file. Move A aside and wait for the removal. Replace current atomically with a link to B, then back to A while A is missing. Wait for each switch notification. Recreate A with generated.js, edit it and finally edit B/generated.js.

Recreating A and editing its file should each report current. Editing B should be silent. The base keeps the original A subscription. On the PR the first switch moves that subscription to B. On the return, [the event passes effective_dir as false](https://github.com/web-infra-dev/rspack/blob/d7481de4c18ab94d65273a6ace39c9c97eba22ef/crates/rspack_watcher/src/events/mod.rs#L336) because current is dangling. [Only the file subscription is checked](https://github.com/web-infra-dev/rspack/blob/d7481de4c18ab94d65273a6ace39c9c97eba22ef/crates/rspack_watcher/src/lib.rs#L437-L441), leaving the directory subscription on B.

| Revision | Recreate A with file | Edit A | Edit B |
| --- | --- | --- | --- |
| Merge base | reported | reported | silent |
| PR head | silent | silent | reported |

## Repeat

Verified three times on Linux x86_64 5.15.120 with Node.js 22.16.0 and rustc 1.102.0-nightly (8eb778d04 2026-11-12). The executable uses real filesystem events, allows two seconds per aggregate notification and checks the exact path and the final contents through current. No second watch call is made.

Run from this directory with separate Rspack worktrees. Set `BASE` to the absolute path at `defa84945d38c42d490c5c5a1f1a22ed4e5299b6` and `HEAD_TREE` to the absolute path at [#17496](https://github.com/web-infra-dev/rspack/pull/17496) commit `d7481de4c18ab94d65273a6ace39c9c97eba22ef`.

```sh
set -eu
example=directory_rollback
for tree in "$BASE" "$HEAD_TREE"; do
  mkdir -p "$tree/crates/rspack_watcher/examples"
  cp "$example.rs" "$tree/crates/rspack_watcher/examples/"
  (cd "$tree" && git rev-parse HEAD && CARGO_TARGET_DIR="$tree/target" CARGO_PROFILE_DEV_DEBUG=0 cargo build --locked -q -p rspack_watcher --example "$example")
done
node verify.mjs "$BASE/target/debug/examples/$example" "$HEAD_TREE/target/debug/examples/$example"
```

The verifier asserts the observed regression. After a fix the head should produce the base result.
