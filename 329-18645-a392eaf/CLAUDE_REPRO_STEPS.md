# One rename can deliver two identical directory aggregates at zero timeout

Watch a directory containing a single file with the public Rust `FsWatcher` on Linux. Rename the file between `a.js` and `b.js` once per trial. Each rename produces two raw notifications. The previous [zero-timeout branch](https://github.com/web-infra-dev/rspack/blob/34809760ea7d6277bfc18ad9de71a73376f94942/crates/rspack_watcher/src/executor.rs#L347-L351) used Tokio to defer the aggregate, allowing both notifications to contribute to a single directory batch.

On [the reviewed revision](https://github.com/web-infra-dev/rspack/blob/a392eaf10d3040dd9585f1c4537fa8212b248318/crates/rspack_watcher/src/aggregator.rs#L191-L194), a zero deadline is already due when the native timer is polled. The watcher can report the directory between the two raw callbacks, then report the same directory again. One observed sequence was `unlink:a.js → batch+ctx → +b.js → batch+ctx`. The file timestamp table was correct after each rename.

| Split renames out of 32 | 0 ms | 5 ms |
| --- | --- | --- |
| Base 3480976 | 0 | 0 |
| Head a392eaf | 15 | 0 |

The exact counts depend on scheduling. The check compares the frequency of splits across revisions and timeout settings. Each trial verifies both raw events, the aggregate contents and the final file entries. This measures Rust callbacks. The JS binding can coalesce queued aggregates, so these results do not count JS rebuilds.

## Run on Linux

Use a Rspack clone containing both commits. From the case directory, run with two unused worktree paths.

```sh
repo="$HOME/git/rspack"
base="$repo/.codex/worktrees/18645-zero-base"
head="$repo/.codex/worktrees/18645-zero-head"
git -C "$repo" worktree add --detach "$base" 34809760ea7d6277bfc18ad9de71a73376f94942
git -C "$repo" worktree add --detach "$head" a392eaf10d3040dd9585f1c4537fa8212b248318
node verify.mjs "$base" "$head"
```

Tested on Linux 5.15.120 x86_64 with Node.js 22.16.0 and Rust nightly-2026-11-13 (rustc 1.102.0-nightly, 8eb778d04). The script builds only the example and its dependencies with each worktree's locked versions.
