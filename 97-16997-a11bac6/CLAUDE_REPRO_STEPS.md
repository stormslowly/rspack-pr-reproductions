# Renaming unrelated output files scans every retained context subdirectory before a source callback

Register a templates context with 1,024 or 4,096 subdirectories. The output directory is separate. One explicitly retained file in it keeps its immediate directory watched. Its 512 temporary output files are unregistered. Rename those files in place, then edit an independent registered source. The reported latency starts after the final rename returns, and ends when the source's aggregate callback arrives. Replacing the renames with unlinks is a control.

| Template subdirectories | Output operations | Merge base, ms | Reviewed head, ms |
| --- | --- | --- | --- |
| 1,024 | 512 renames | 23, 25 | 143, 137 |
| 4,096 | 512 renames | 25, 25 | 481, 506 |
| 4,096 | 512 unlinks | 6, 6 | 6, 6 |

Both builds reported the source edit and excluded the output files from their change and removal sets. At the larger size the rename calls themselves took 7 ms on the base and 6–7 ms on the head. A regular-file unlink takes the file-only fast path. A rename-from reaches the prefix lookup, which scans the entire context-subdirectory set for each source name. [Event classification](https://github.com/web-infra-dev/rspack/blob/a11bac675ed92c0dfe2f2db1e2256560944ca052/crates/rspack_watcher/src/watch_event_source/mod.rs#L709-L719) · [Subdirectory lookup](https://github.com/web-infra-dev/rspack/blob/a11bac675ed92c0dfe2f2db1e2256560944ca052/crates/rspack_watcher/src/watch_event_source/mod.rs#L664-L678)

In a separate optimized local attribution run, the diagnostic build classified only this fixture's known ordinary-file rename sources as file-only. The post-rename delay for 4,096 subdirectories was 762–768 ms with exact source and 27 ms in the diagnostic run.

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
