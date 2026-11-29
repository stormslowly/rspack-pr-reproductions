# Reapplying the same permissions to an appeared directory reports another change

Register an absent `generated` path as missing. Move an empty directory with an old mtime into place and wait for the genuine appearance event. Reapply the directory's existing permission bits with `chmod`. Edit a separate registered file as a positive control for event delivery. Run on Linux to use real inotify events.

| Observation | Merge base | PR |
| --- | --- | --- |
| Initial directory appearance reported | Yes | Yes |
| Mode and mtime unchanged after chmod | Yes | Yes |
| Directory reported changed after chmod | No | Yes |
| Independent file edit reported | Yes | Yes |

The directory branch returns true even when the last reported baseline already records a directory. A consumer can receive a new invalidation without a content or mode change. With the same fixture on Linux, Watchpack 2.6.4 reported the sentinel edit and suppressed the redundant directory notification. [Rspack directory check](https://github.com/web-infra-dev/rspack/blob/fc99651e1ce898534e34d74bd1f4ec916ae22a06/crates/rspack_watcher/src/paths/time_info.rs#L263-L272) · [Watchpack directory handling](https://github.com/webpack/watchpack/blob/c68fe7cad300ce9c1b499afde6714f02fbe1fff1/lib/DirectoryWatcher.js#L461-L496)

## Repeat

Run from this case directory with Node.js 22.

```sh
gh run download 45994103736 -R web-infra-dev/rspack -n bindings-x86_64-unknown-linux-gnu -D base
gh run download 46216389490 -R web-infra-dev/rspack -n bindings-x86_64-unknown-linux-gnu -D head
node verify.mjs base/rspack.linux-x64-gnu.node head/rspack.linux-x64-gnu.node
```

The comparison ran on Linux x86-64 with glibc and Node.js 22.22.3. The control artifact was built at merge base `15ba844c2da0d8ff0ebbcd0e54fe929b06ab3de2`. The reviewed head is `fc99651e1ce898534e34d74bd1f4ec916ae22a06`. Its CI binding was compiled from test merge `9c2d2de2bec6c738dcc0e3d903b74aa9eb48f1eb`, with parents `c7a73064f4d492c71157d807f027b162e1854411` and `fc99651e1ce898534e34d74bd1f4ec916ae22a06`. The watcher and its Node binding wrapper match the reviewed head. [Control build](https://github.com/web-infra-dev/rspack/actions/runs/45994103736/job/140489248131) · [Candidate build](https://github.com/web-infra-dev/rspack/actions/runs/46216389490/job/141207074158)
