# The mid-registration test passes a known watcher regression after its five-second timeout

The test pauses a second file in the async `ignored` callback, replaces the first file, waits for a change, and reads the timestamp. Its contract requires that read to happen while the second registration is still pending. The callback discards the result of a five-second timeout and returns `false` when it expires. That lets registration finish before the assertion runs. [Reviewed test](https://github.com/web-infra-dev/rspack/blob/2b7925673c1b19fc17f13426b03e098a05b7236d/crates/rspack_watcher_testing/tests/time_info_contracts.rs#L143-L149)

## Observed on Linux x86-64

| Test and scheduling | Merge base `44b3bfd` | Reviewed head `2b79256` | Watcher with known regression `77547f9` |
| --- | --- | --- | --- |
| Reviewed test, ordinary scheduling | Pass | Pass | Fail, edited file missing |
| Reviewed test, caller resumes 5.5 seconds after rename | Pass | Pass | **Pass** |
| Explicit release required, same 5.5-second delay | Pass | Pass | **Fail, edited file missing** |

In the failing snapshots the only file is `initial.txt`. The expected `item0.txt` timestamp is `1700000000000`. On the historical revision, a real compiler rebuild can report the change while omitting that timestamp. [Original compiler reproduction](../67-16947-77547f9/CLAUDE_REPRO_STEPS.md)

`strace` delays the calling test thread at **syscall exit**. The kernel has already completed the rename and the watcher threads can process the real filesystem event. The verifier checks the successful rename in each trace. It also builds a separate control test with one substitution, replacing the callback's timeout with `allow.notified().await`. The ordinary event-wait deadline remains in both tests.

## Run

Use Linux x86-64 with Git, tar, Node.js, strace supporting `delay_exit`, and the Rust toolchain pinned by Rspack. The recorded run used Node.js 22.22.3, strace 6.1, and Rust nightly-2026-11-13. From this case directory, point the verifier at an Rspack clone that contains the three commits.

```sh
node verify.mjs /path/to/rspack
```

If the older force-pushed PR commit is missing from the clone, fetch the source commits first.

```sh
git -C /path/to/rspack fetch origin 2b7925673c1b19fc17f13426b03e098a05b7236d 77547f9a4633d799cca11db163b7f640a7582a85
```

The verifier exports each revision into its own temporary directory and builds only the Rust integration tests it runs. It takes the reviewed test verbatim from Git for all three builds. The comparison exits successfully only if all nine outcomes match the table.

## Source revisions

- The reviewed commit is `2b7925673c1b19fc17f13426b03e098a05b7236d`. Its parent and merge base is `44b3bfd386c9f037c6d67b45f769a36aa32aebf7`. GitHub's CI merge `ab3c21f8b34c73f9a59482614631259ae58a9be9` has the merge base and reviewed head as its first and second parents. The head and CI merge share tree `74ef4d522c3e0363ffa83cbe65f120ca6d191c14`. [Reviewed PR](https://github.com/web-infra-dev/rspack/pull/16958)
- The known defective watcher is `77547f9a4633d799cca11db163b7f640a7582a85`, with parent `f4c21b630a745c5855431c7b87fd10739e48d7e5`. Its historical CI merge `0247279e1e9212cc3b7d7dd788d36929c2e9ad4f` has those two commits as parents in base, head order and shares tree `bd19e817a8d1fe7217f74cc1ea6c0e5fb0174474` with the defective revision. [Historical implementation](https://github.com/web-infra-dev/rspack/blob/77547f9a4633d799cca11db163b7f640a7582a85/crates/rspack_watcher/src/paths.rs#L314-L318)
