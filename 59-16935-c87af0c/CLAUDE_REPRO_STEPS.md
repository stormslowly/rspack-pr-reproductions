# Following a link to a sibling directory loses its surviving file timestamp on withdrawal

Enable `followSymlinks` and create `templates/alias` pointing to its sibling `templates/shared`. Register the symlink in `files`, and both the symlink and `templates` in `directories`. Withdraw the contexts in separate cycles, leaving the file subscription active. The initial filesystem is identical for both orders and no file is modified during the observation.

| Order of withdrawal | Control file timestamp | PR file timestamp |
| --- | --- | --- |
| Link first, parent second | `1600000000000` | Existence-only, timestamp absent |
| Parent first, link second | `1600000000000` | `1600000000000` |

Both orders end with exactly one file row for the link and no directory row for it. On Linux, [Watchpack 2.6.4](https://github.com/webpack/watchpack/tree/c68fe7cad300ce9c1b499afde6714f02fbe1fff1) also retained `1600000000000` after withdrawing the link context first. This fixture exercises the in-tree target with following enabled. The earlier [non-following, external-target case](../56-16935-82c616b/CLAUDE_REPRO_STEPS.md) passes on the reviewed revision.

The context scanner treats a link to a sibling directory as the symlink itself. The withdrawal path follows it and classifies it solely by the target's type. That replaces the independent file record with a directory baseline. [Scan classification](https://github.com/web-infra-dev/rspack/blob/c87af0c7d93705b3f1af60004866cd499b5764fa/crates/rspack_watcher/src/paths/scan.rs#L163-L173) · [Withdrawal classification](https://github.com/web-infra-dev/rspack/blob/c87af0c7d93705b3f1af60004866cd499b5764fa/crates/rspack_watcher/src/paths/entries.rs#L98-L106)

## Repeat

Run from this case directory:

```sh
gh run download 45994103736 -R web-infra-dev/rspack -n bindings-x86_64-unknown-linux-gnu -D base
gh run download 46238148549 -R web-infra-dev/rspack -n bindings-x86_64-unknown-linux-gnu -D head
node verify.mjs base/rspack.linux-x64-gnu.node head/rspack.linux-x64-gnu.node
```

The control is the [Linux GNU binding at the merge base](https://github.com/web-infra-dev/rspack/actions/runs/45994103736/job/140489248131), `15ba844c2da0d8ff0ebbcd0e54fe929b06ab3de2`. The reviewed head is `c87af0c7d93705b3f1af60004866cd499b5764fa`. Its [CI run](https://github.com/web-infra-dev/rspack/actions/runs/46238148549) uses test merge `65225ee9befcf53d6fe2c5d00e138037816849d2`, with parents `183f0bcfc24635d9474999bf3eae2a919578daca` and the reviewed head. The watcher sources match the reviewed head. The live comparison uses separate processes on x86-64 Linux with glibc and Node.js 22.22.3.
