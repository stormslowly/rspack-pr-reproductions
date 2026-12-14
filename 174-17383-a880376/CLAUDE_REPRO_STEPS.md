# Watching a context file symlink as a file dependency suppresses context notification on external target edits

Watch directory `ctx/` with `follow_symlinks: true` when `ctx/link.js` is an
aged symlink pointing to `../outside/real.js` (an absolute target in the
example). Compare two subscriptions on the same head revision:

- `ctx-only` (working control): watch only `directories: [ctx]`.
- `ctx+file` (trigger): watch `directories: [ctx]` and `files: [ctx/link.js]`,
  matching the normal bundler state when a context dependency and one of its
  symlinked module paths are both subscribed.

Edit `outside/real.js`. Both variants should deliver `ctx` in the aggregated
changes and advance `ctx`'s directory `safe_time`.

| Revision | Subscription | `ctx` notified | `link.js` notified | `ctx` `safe_time` advanced |
| --- | --- | --- | --- | --- |
| Merge base `32fd21f919f0ee129a237251a809c6c326ba0032` | `ctx-only` | `false` | `false` | `false` |
| Merge base `32fd21f919f0ee129a237251a809c6c326ba0032` | `ctx+file` | `false` | `true` | `false` |
| PR head `a8803766df7ec70d7d66956bb96191bcad0a158b` | `ctx-only` (control) | `true` | `false` | `true` |
| PR head `a8803766df7ec70d7d66956bb96191bcad0a158b` | `ctx+file` (trigger) | `false` | `true` | `false` |

When `outside/real.js` changes, [Trigger dispatches `EventOrigin::Linked(mtime)`](https://github.com/web-infra-dev/rspack/blob/a8803766df7ec70d7d66956bb96191bcad0a158b/crates/rspack_watcher/src/trigger.rs#L61-L82)
for `ctx/link.js`. Inside [`update_present_entry`](https://github.com/web-infra-dev/rspack/blob/a8803766df7ec70d7d66956bb96191bcad0a158b/crates/rspack_watcher/src/events/present.rs#L103-L106),
`EventOrigin::Linked(mtime)` is only consulted in the `!is_watched_path` branch
of [`update_non_dir_entry`](https://github.com/web-infra-dev/rspack/blob/a8803766df7ec70d7d66956bb96191bcad0a158b/crates/rspack_watcher/src/events/present.rs#L215-L226).
When `ctx/link.js` is also an explicit file (or missing) subscriber,
`is_watched_path` is `true`, so `dedup_watched_entry` runs first using
`entry.mtime` (the symlink's own unchanged `lstat` mtime) instead of the linked
target mtime. Because the symlink is aged and matches the scanned baseline,
`dedup_watched_entry` returns `false`, skipping the linked event before `ctx`
is notified or its `safe_time` is updated.

## Run

Use separate Rspack worktrees at the revisions above. Set `BASE` and
`HEAD_TREE` to their absolute paths and run from this case directory. Verified
three times on Linux x86-64 with `rustc 1.97.1 (8bab26f4f 2026-07-14)`,
Node.js `v22.16.0`, and `notify 9.0.0`.

```bash
set -e
case_dir="$PWD"
for tree in "$BASE" "$HEAD_TREE"; do
  (
    cd "$tree"
    mkdir -p crates/rspack_watcher/examples
    cp "$case_dir/watched_link_dedup.rs" crates/rspack_watcher/examples/
    CARGO_TARGET_DIR="$tree/target" cargo build --locked -p rspack_watcher --example watched_link_dedup
  )
done
node verify.mjs "$BASE/target/debug/examples/watched_link_dedup" "$HEAD_TREE/target/debug/examples/watched_link_dedup"
```

## Rechecked on `f9e30c4`

Still reproduces identically against merge base `4d05e419f5d4407f152cabf29d11d832db6c5cdb` and PR head `f9e30c4fe2b157c802d99cacd61598ba27ef21ed` on Linux x86-64 (`head ctx-only`: `has_ctx=true safe_advanced=true`; `head ctx+file`: `has_ctx=false safe_advanced=false`).
