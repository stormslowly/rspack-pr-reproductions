# Replacing a directory symlink with a real directory during withdrawal skips its parent notification

With `followSymlinks: false`, register `templates/current` both as a file and as a directory context. Also register `templates` as a context. Replace the symlink with a staged real directory and withdraw only the child's directory subscription. The original link and replacement directory have distinct, aged mtimes. The file subscription and parent context remain active.

The fixture uses real `unlink` and `rename` operations. Its ignore predicate accepts every input and waits for the queued withdrawal before releasing the incoming filesystem event. A separate checkpoint context makes completion of the FIFO watch updates observable. The same native comparison also reproduced without waiting in the event predicate.

| Observation | Merge base | PR |
| --- | --- | --- |
| Replacement is a real directory and its disk event reaches the predicate | Yes | Yes |
| Undelayed callback reports the replacement | Yes | No |
| `changedFiles` includes the still-watched parent | Yes | No |
| Independent sentinel edit delivered | Yes | Yes |

Withdrawing the explicit directory context records the newly materialized directory's mtime in the parent's watcher. The pending event sees that mtime as already reported and gets filtered before reaching the parent. The [symlink-to-symlink retarget case](../58-16935-c87af0c/CLAUDE_REPRO_STEPS.md) exercises the other branch and passes on this head. [Directory withdrawal](https://github.com/web-infra-dev/rspack/blob/7fc75753e24df442ac4268381ced7cd05bc4ba88/crates/rspack_watcher/src/paths/entries.rs#L108-L120) · [Event deduplication](https://github.com/web-infra-dev/rspack/blob/7fc75753e24df442ac4268381ced7cd05bc4ba88/crates/rspack_watcher/src/paths/time_info.rs#L297-L315)

## Repeat

Run from this case directory on Linux:

```sh
gh run download 45994103736 -R web-infra-dev/rspack -n bindings-x86_64-unknown-linux-gnu -D base
gh run download 46241220031 -R web-infra-dev/rspack -n bindings-x86_64-unknown-linux-gnu -D head
node verify.mjs base/rspack.linux-x64-gnu.node head/rspack.linux-x64-gnu.node
```

The comparison used x86-64 Linux with glibc and Node.js 22.22.3. The control [CI binding](https://github.com/web-infra-dev/rspack/actions/runs/45994103736/job/140489248131) was built at the PR's merge base, `15ba844c2da0d8ff0ebbcd0e54fe929b06ab3de2`. The reviewed head was `7fc75753e24df442ac4268381ced7cd05bc4ba88`. Its [CI binding](https://github.com/web-infra-dev/rspack/actions/runs/46241220031/job/141278450551) was built at test merge `f08dd1f5046d6313ebc69a3756d847b0da26ff6e`, whose parents are `d5c46486f85eaadaf6c542446814e485a4023f98` and the reviewed head. The watcher and its JS binding sources match the reviewed head. The [first-parent binding](https://github.com/web-infra-dev/rspack/actions/runs/46239476671/job/141272992277) also produced the expected control result.
