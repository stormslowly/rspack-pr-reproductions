# Retargeting an intermediate symlink reports a switch but keeps watching the previous directory

With `follow_symlinks: true`, subscribe only to `current -> A` in `directories`. Create `stable -> B`, atomically switch current to stable and wait for the aggregate notification. Replace only stable with a link to A. Wait up to two seconds for each callback. Check that current resolves to A, edit A/generated.js and then edit B/generated.js.

| Revision | Replace stable | Edit A | Edit B |
| --- | --- | --- | --- |
| Merge base | silent | reported | silent |
| PR head | reported | silent | reported |

The base keeps watching A throughout. The regression is the lost notification for A and the stale event from B after the rollback. The PR tracks the newly introduced stable hop and reports a change to current on the second switch. But [the directory lookup uses the event path](https://github.com/web-infra-dev/rspack/blob/ab5e9590211ac987d790a8dc4b774d6f60d023bd/crates/rspack_watcher/src/subscriptions/update.rs#L109-L113). Only current is registered as a logical directory. Looking up stable misses its subscriber, leaving the physical watch on B. The probe also verifies that reading through current returns the edited contents of A.

## Repeat

Verified three times on Linux x86_64 5.15.120 with Node.js 22.16.0 and rustc 1.102.0-nightly (8eb778d04 2026-11-12). The example uses the Rust watcher directly with real OS events.

Run from this directory. Set `BASE` to the absolute path of a Rspack worktree at `defa84945d38c42d490c5c5a1f1a22ed4e5299b6`. Set `HEAD_TREE` to a separate worktree at [#17496](https://github.com/web-infra-dev/rspack/pull/17496) commit `ab5e9590211ac987d790a8dc4b774d6f60d023bd`.

```sh
set -eu
example=inner_link
for tree in "$BASE" "$HEAD_TREE"; do
  mkdir -p "$tree/crates/rspack_watcher/examples"
  cp "$example.rs" "$tree/crates/rspack_watcher/examples/"
  (cd "$tree" && git rev-parse HEAD && CARGO_TARGET_DIR="$tree/target" CARGO_PROFILE_DEV_DEBUG=0 cargo build --locked -q -p rspack_watcher --example "$example")
done
node verify.mjs "$BASE/target/debug/examples/$example" "$HEAD_TREE/target/debug/examples/$example"
```

The verifier checks the recorded regression. After a fix, check the observations against the expected behavior above.
