# Switching a watched directory back through a stable alias leaves the watcher on the previous target

With `follow_symlinks: true`, watch only the directory symlink `current -> A`. Create `stable -> A`. Atomically replace current with a link to B, then a link to stable. Wait for each switch notification. Both directories and their generated.js files exist throughout. Edit A/generated.js and then B/generated.js.

Editing A should report current and editing B should be silent. This comparison concerns the final state after returning to A. The base retains A throughout. On the PR the first switch moves the subscription to B. The return changes the link chain from `[current]` to `[stable, current]`, so [the refresh exits early](https://github.com/web-infra-dev/rspack/blob/d7481de4c18ab94d65273a6ace39c9c97eba22ef/crates/rspack_watcher/src/subscriptions/update.rs#L119-L121). The watcher still listens to B even though reading through current returns the edit to A.

| Revision | Edit A | Edit B |
| --- | --- | --- |
| Merge base | reported | silent |
| PR head | silent | reported |

## Repeat

Verified three times on Linux x86_64 5.15.120 with Node.js 22.16.0 and rustc 1.102.0-nightly (8eb778d04 2026-11-12). The executable uses real filesystem events, allows two seconds per aggregate notification and checks the exact path and the final contents through current. No second watch call is made.

Run from this directory with separate Rspack worktrees. Set `BASE` to the absolute path at `defa84945d38c42d490c5c5a1f1a22ed4e5299b6` and `HEAD_TREE` to the absolute path at [#17496](https://github.com/web-infra-dev/rspack/pull/17496) commit `d7481de4c18ab94d65273a6ace39c9c97eba22ef`.

```sh
set -eu
example=alias_directory
for tree in "$BASE" "$HEAD_TREE"; do
  mkdir -p "$tree/crates/rspack_watcher/examples"
  cp "$example.rs" "$tree/crates/rspack_watcher/examples/"
  (cd "$tree" && git rev-parse HEAD && CARGO_TARGET_DIR="$tree/target" CARGO_PROFILE_DEV_DEBUG=0 cargo build --locked -q -p rspack_watcher --example "$example")
done
node verify.mjs "$BASE/target/debug/examples/$example" "$HEAD_TREE/target/debug/examples/$example"
```

The verifier asserts the observed regression. After a fix the head should produce the base result.
