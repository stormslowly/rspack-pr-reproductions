# Polling reports an unchanged directory

[Rspack PR #17965](https://github.com/web-infra-dev/rspack/pull/17965)

Register an existing directory `src` in the missing set and a sibling file `marker.js` in the files set. Leave the directory alone. Count its raw and aggregated changes during registration and the next 400 ms. Edit the sibling as a positive control and verify the directory mtime remains unchanged.

In the idle case the mtime is 60 s old and the directory is created more than 2 s before registration, outside the initial timestamp accuracy window. Expect silence. The second case models filesystem clock skew with an mtime 60 s ahead. An initial notification is allowed, but subsequent scans should see the same directory.

| Input | Merge base raw / aggregate | PR head raw / aggregate |
| --- | --- | --- |
| Idle | 0 / 0 | 1 / 1 |
| Clock ahead | 1 / 1 | 8 / 8 |

The exact count depends on scheduling. Both versions report the control edit. The initial scan can leave the reported directory mtime unset when the start time filters out its event. The first incremental scan treats that as a change. An mtime ahead of the local clock also satisfies the timestamp accuracy check on every poll even though it stays equal.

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
