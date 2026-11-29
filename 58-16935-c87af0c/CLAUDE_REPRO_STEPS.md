# Withdrawing a symlink context can swallow its retarget event for the surviving parent

With `followSymlinks: false`, watch both `templates` and its directory symlink `templates/current` as contexts. Withdraw only the link context. During that update, atomically replace the link to `target-a` with a staged link to `target-b`. The two links have different, aged mtimes. The parent remains subscribed throughout.

The real move is timed using an ignore predicate that accepts every path. A newly added marker outside the contexts identifies completion of the second watch update. Holding the link's live event until the marker has been backfilled makes the event order repeatable. A subsequent write to a separate registered file is a delivery control.

| Observation | Merge base | PR |
| --- | --- | --- |
| Snapshot includes the replacement link's mtime | Yes | Yes |
| Undelayed callback names the changed link | Yes | No |
| Aggregate lists the surviving parent in `changedFiles` | Yes | No |
| Separate registered edit delivered | Yes | Yes |

The PR re-reads the link during withdrawal and records mtime `1600000900000` for the parent before handling the real change from `1600000000000`. The subsequent context-file comparison sees the same aged mtime and drops the event. [Withdrawal](https://github.com/web-infra-dev/rspack/blob/c87af0c7d93705b3f1af60004866cd499b5764fa/crates/rspack_watcher/src/paths/entries.rs#L120-L126) · [Event suppression](https://github.com/web-infra-dev/rspack/blob/c87af0c7d93705b3f1af60004866cd499b5764fa/crates/rspack_watcher/src/directory_watcher.rs#L139-L148)

A separate run without the wait in the link-event predicate also dropped the link and parent notifications on the reviewed binding. The independent file edit was delivered.

## Repeat

Run from this case directory:

```sh
gh run download 45994103736 -R web-infra-dev/rspack -n bindings-x86_64-unknown-linux-gnu -D base
gh run download 46238148549 -R web-infra-dev/rspack -n bindings-x86_64-unknown-linux-gnu -D head
node verify.mjs base/rspack.linux-x64-gnu.node head/rspack.linux-x64-gnu.node
```

The control is the [Linux GNU binding at the merge base](https://github.com/web-infra-dev/rspack/actions/runs/45994103736/job/140489248131), `15ba844c2da0d8ff0ebbcd0e54fe929b06ab3de2`. The reviewed head is `c87af0c7d93705b3f1af60004866cd499b5764fa`. Its [CI run](https://github.com/web-infra-dev/rspack/actions/runs/46238148549) uses test merge `65225ee9befcf53d6fe2c5d00e138037816849d2`, with parents `183f0bcfc24635d9474999bf3eae2a919578daca` and the reviewed head. The watcher sources match the reviewed head. The live comparison uses separate processes on x86-64 Linux with glibc and Node.js 22.22.3.
