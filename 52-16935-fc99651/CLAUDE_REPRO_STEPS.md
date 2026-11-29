# Unwatching a parent makes an existing missing dependency read as absent

The build observes `assets/generated` absent. A staged directory with an old mtime is renamed into place before native watch registration, so the first scan discovers its presence. Keep the `missing` subscription active for all three cycles. Add a context subscription for `assets` in the second cycle and remove only that subscription in the third. Each cycle waits for a separate readiness marker outside the context.

| Snapshot of `assets/generated` | Merge base | PR |
| --- | --- | --- |
| After the first scan | Present | Present |
| While watching `assets` | Present | Present |
| After unwatching `assets` | Present | Missing |
| Directory exists on disk throughout the three snapshots | Yes | Yes |

The expected result is a present entry after withdrawing the parent context. Its scan calls `set_directory` on the child and clears the earlier record from the missing-dependency scan. The parent temporarily supplies its own existence entry. When it unsubscribes, the remaining missing subscription exports null. [Record clearing](https://github.com/web-infra-dev/rspack/blob/fc99651e1ce898534e34d74bd1f4ec916ae22a06/crates/rspack_watcher/src/directory_watcher.rs#L103-L113)

## Repeat

Run from this case directory with Node.js 22.

```sh
gh run download 45994103736 -R web-infra-dev/rspack -n bindings-x86_64-unknown-linux-gnu -D base
gh run download 46216389490 -R web-infra-dev/rspack -n bindings-x86_64-unknown-linux-gnu -D head
node verify.mjs base/rspack.linux-x64-gnu.node head/rspack.linux-x64-gnu.node
```

The comparison ran on Linux x86-64 with glibc and Node.js 22.22.3. The control artifact was built at merge base `15ba844c2da0d8ff0ebbcd0e54fe929b06ab3de2`. The reviewed head is `fc99651e1ce898534e34d74bd1f4ec916ae22a06`. Its CI binding was compiled from test merge `9c2d2de2bec6c738dcc0e3d903b74aa9eb48f1eb`, with parents `c7a73064f4d492c71157d807f027b162e1854411` and `fc99651e1ce898534e34d74bd1f4ec916ae22a06`. The watcher and its Node binding wrapper match the reviewed head. [Control build](https://github.com/web-infra-dev/rspack/actions/runs/45994103736/job/140489248131) · [Candidate build](https://github.com/web-infra-dev/rspack/actions/runs/46216389490/job/141207074158)
