# Polling misses edits after read permission returns

[Rspack PR #17965](https://github.com/web-infra-dev/rspack/pull/17965)

Watch `src/entry.js` and a sibling control file `marker.js`. Make `src` searchable but unreadable (0111) for 500 ms. Confirm that listing fails with permission denied, restore 0700, confirm listing succeeds and wait 500 ms before editing the file. Keep the same subscription throughout.

The edit should trigger a raw change and an aggregate change after read access returns. No file was unlinked.

| Observation | Merge base | PR head |
| --- | --- | --- |
| While unreadable | Silent | Raw removal and aggregate deletion of entry.js |
| Edit after restoration | Raw and aggregate changes | Neither callback in 1 s or during the later control edit |
| Control edit | Both callbacks | Both callbacks |
| Final timestamp | Matches disk | Matches disk |

The final timestamp alone would hide the missed notification. The time information API can stat an untracked file. On head the failed scan releases the directory watch before the next timer is armed, and the parent guard skips unreadable children. The normal native recovery callback is unavailable in polling mode.

## Reproduce

Tested on Linux x86_64 (5.15.120), Node.js 22.16.0, Rust nightly-2026-11-13 (1.102.0-nightly 8eb778d04). Run as a non-root user in this case directory with two disposable Rspack worktrees. The build script checks their revisions and builds the same example in separate target directories. Only the public Rust watcher API is exercised.

```sh
repo="$HOME/git/rspack"
base="$repo/.codex/worktrees/review-17965-base"
head="$repo/.codex/worktrees/review-17965-head"
git -C "$repo" fetch origin refs/pull/17965/head
git -C "$repo" worktree add --detach "$base" 8192bfbb6ff80599460a7b8fab261951f139fff9
git -C "$repo" worktree add --detach "$head" 5bdb469e01e759f47cdcc9870dfe9ae783f3501e
export CARGO_PROFILE_DEV_DEBUG=0 RUSTC_WRAPPER=""
bash build.sh "$base" "$head"
node verify.mjs "$base" "$head"
```

If the two worktrees already exist at these revisions, skip the worktree creation commands. The verifier succeeds when it reproduces the difference. Both revisions receive a 50 ms poll interval and a 20 ms aggregate timeout. The merge base ignores the interval and uses native notifications. The PR uses polling.

## Rechecked on e5e92fe

The same probe and verifier reproduce the missed edit on `e5e92fe53d26ac7819bb1341e9408a07483af222` against the same merge base. The new [timer registration](https://github.com/web-infra-dev/rspack/blob/e5e92fe53d26ac7819bb1341e9408a07483af222/crates/rspack_watcher/src/event_source/poll.rs#L209-L215) still skips the released directory.

Use the worktrees and build settings from [case 249](../249-17965-e5e92fe/CLAUDE_REPRO_STEPS.md#reproduce). Run from this directory as an unprivileged user, updating only the revision check in a copy of the build script.

```sh
sed 's/5bdb469e01e759f47cdcc9870dfe9ae783f3501e/e5e92fe53d26ac7819bb1341e9408a07483af222/' build.sh > build-reviewed.sh
bash build-reviewed.sh "$base" "$head"
node verify.mjs "$base" "$head"
```
