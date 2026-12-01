# One extra ordinary-file rename can force every live directory watch to be reinstalled

Each of 8,192 source directories has an explicitly registered file. The generated-output directory has one retained file and unregistered temporary files. Rename either 1,023 or 1,024 temporary files, then wait for an independent source callback to drain the event backlog. Issue a fresh `watch()` request that only exchanges two marker files in an already watched directory. No watched directory moves or changes inode. The timer covers that second registration until its new marker is delivered. A later edit to an existing source must also be delivered.

| Unregistered files renamed | Merge base, next registration in ms | Reviewed head, next registration in ms |
| --- | --- | --- |
| 1,023 | 44, 48 | 74, 77 |
| 1,024 | 49, 48 | 207, 209 |

Both versions reported the final source edit. Rename-from records for ordinary files enter the eviction set. Its 1,024-path cap switches to global eviction, causing unchanged physical watches to be installed again. [Recording evictions](https://github.com/web-infra-dev/rspack/blob/a11bac675ed92c0dfe2f2db1e2256560944ca052/crates/rspack_watcher/src/watch_event_source/mod.rs#L177-L196) · [Rename classification](https://github.com/web-infra-dev/rspack/blob/a11bac675ed92c0dfe2f2db1e2256560944ca052/crates/rspack_watcher/src/watch_event_source/mod.rs#L709-L725) · [Marking slots as evicted](https://github.com/web-infra-dev/rspack/blob/a11bac675ed92c0dfe2f2db1e2256560944ca052/crates/rspack_watcher/src/watch_event_source/plan.rs#L360-L383)

A separate `strace -f -e trace=inotify_add_watch` run used the same input with 64 source directories. The base issued 66 calls with either number of renames. The head issued 66 at 1,023 renames and 132 at 1,024. The timings in the table were taken without tracing. In a matched local build, classifying this fixture's known regular-file renames as file-only reduced the 1,024-rename registration from 212–229 ms to 75 ms.

## Run the comparison

From this case directory on Linux x86-64 with glibc and Node.js 22, run:

```sh
gh run download 46626378335 -R web-infra-dev/rspack -n bindings-x86_64-unknown-linux-gnu -D ../base
gh run download 46724377188 -R web-infra-dev/rspack -n bindings-x86_64-unknown-linux-gnu -D ../head
node verify.mjs
```

The verifier accepts absolute paths to the base and head bindings as its first two arguments. Each trial uses a fresh process and real filesystem operations.

The trials used Linux x86-64, kernel 5.15.120, glibc 2.36 and Node.js 22.22.3. CI Diff built both source revisions directly. GitHub's test merge `2e6bf44a935ac1f0d6031e3fc474dcf8cb8d75fa` has parents `af6c9858c63026e1de096a18545c843d1a075c6f` and `a11bac675ed92c0dfe2f2db1e2256560944ca052`. It shares Git tree `3c2d0d8410596405ba4f3995beeae40fe95b3958` with the head. [Reviewed CI build](https://github.com/web-infra-dev/rspack/actions/runs/46724377188/job/142918161850) · [Test merge](https://github.com/web-infra-dev/rspack/commit/2e6bf44a935ac1f0d6031e3fc474dcf8cb8d75fa)

| Extracted binding | Revision | SHA-256 |
| --- | --- | --- |
| [Merge base](https://github.com/web-infra-dev/rspack/actions/runs/46626378335/artifacts/15477065726) | `af6c9858c63026e1de096a18545c843d1a075c6f` | `57574fdb25d49396d15be30c38687dd73d21533a9d7e6a0717b1005cf5886e92` |
| [Reviewed head](https://github.com/web-infra-dev/rspack/actions/runs/46724377188/artifacts/15528191869) | `a11bac675ed92c0dfe2f2db1e2256560944ca052` | `6c9675710283bcacbf481a3adb583fe67c6246c41af00372f61f43d35332ca16` |
