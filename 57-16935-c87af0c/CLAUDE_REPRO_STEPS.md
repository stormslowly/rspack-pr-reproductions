# The initial scan can consume the only notification for a newly arrived directory

A real Rspack plugin emits `choice.txt` with fallback content when an optional generated directory is missing. It adds the absent path to `compilation.missingDependencies`. A directory with an old mtime is renamed into place during the first watch registration, **after the OS watch is installed**. This is a genuine filesystem change after the build observed the absence.

The ignore predicate accepts every path. Its callback on the single context-scan marker times the move. Its callback on the real inotify event waits for the native snapshot to contain the directory before allowing event classification to continue. This selects an ordering in which the missing-dependency backfill completes first. The verifier observes the output and then edits the independent JavaScript entry to confirm the watch is still active.

| Observation | Merge base | PR |
| --- | --- | --- |
| Snapshot contains the directory and the matcher sees its live event | Yes | Yes |
| Directory arrival triggers an automatic rebuild | Yes | No |
| Emitted asset after arrival | `generated` | `fallback` |
| Emitted asset after the independent entry edit | `generated` | `generated` |

The scanner records the directory's mtime as already reported even when its old timestamp prevents a scan notification. The queued live event matches that reported baseline and is suppressed. [Scanner decision](https://github.com/web-infra-dev/rspack/blob/c87af0c7d93705b3f1af60004866cd499b5764fa/crates/rspack_watcher/src/scanner.rs#L133-L142)

The comparison was also repeated with the wait removed from the live-event predicate: the control rebuilt on the move, while the reviewed binding kept the fallback asset until the entry edit.

## Repeat

Use the same built JavaScript core for both bindings. Set `repo` to a configured Rspack checkout with its `packages/rspack/dist/index.js` built. From this case directory, run:

```sh
gh run download 45994103736 -R web-infra-dev/rspack -n bindings-x86_64-unknown-linux-gnu -D base
gh run download 46238148549 -R web-infra-dev/rspack -n bindings-x86_64-unknown-linux-gnu -D head
RSPACK_CORE="$repo/packages/rspack/dist/index.js" node verify.mjs base/rspack.linux-x64-gnu.node head/rspack.linux-x64-gnu.node
```

The control is the [Linux GNU binding at the merge base](https://github.com/web-infra-dev/rspack/actions/runs/45994103736/job/140489248131), `15ba844c2da0d8ff0ebbcd0e54fe929b06ab3de2`. The reviewed head is `c87af0c7d93705b3f1af60004866cd499b5764fa`. Its [CI run](https://github.com/web-infra-dev/rspack/actions/runs/46238148549) uses test merge `65225ee9befcf53d6fe2c5d00e138037816849d2`, with parents `183f0bcfc24635d9474999bf3eae2a919578daca` and the reviewed head. The watcher sources match the reviewed head. The live comparison uses separate processes on x86-64 Linux with glibc and Node.js 22.22.3.
