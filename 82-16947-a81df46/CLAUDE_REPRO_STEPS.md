# Replacing one source subscription can drop an edit in a retained Linux context

The fixture watches a templates context with 1,024 child directories, an unresolved generated path deep enough to request recursive inotify coverage, and a separate source file. Only the separate source subscription changes across watch cycles. Both the base and PR hold kernel watches on all 1,024 child directories before and after each update.

| Observation | Main baseline | Reviewed PR |
| --- | --- | --- |
| Child watch descriptors replaced on each cycle | 0 of 1,024 | 1,024 of 1,024 |
| Time to report the new source marker, six updates | 5.7–8.0 ms | 35.3–41.4 ms |
| Context change for a save during rewatch | Received | Missing |
| Snapshot after an independent source notification | Reflects the save | Keeps the original mtime |
| Next save after rewatch | Received | Received |

The Linux verifier reads `/proc/self/fdinfo` to identify the same directory inodes across cycles. In the edit trial it saves one template while its kernel watch is absent, and confirms the inode is still unwatched after the write. The base keeps coverage continuously, so the verifier writes after its observation deadline. An unrelated source notification drains the event stream before the timestamp check. A later save to the same template proves the rebuilt watch works. Both edit trials per revision agreed.

The analyzer's explicit patterns are applied before adding the nest of discovered directories. The first call removes previous child patterns it regards as stale, and the second call adds the surviving children back. [Reapplying the nested watches](https://github.com/web-infra-dev/rspack/blob/a81df4641c9b263f958ab14aff406c550f6c460a/crates/rspack_watcher/src/lib.rs#L485) · [Removing unmatched paths](https://github.com/web-infra-dev/rspack/blob/a81df4641c9b263f958ab14aff406c550f6c460a/crates/rspack_watcher/src/disk_watcher.rs#L65)

## Repeat the comparison

Run on Linux x86-64 with glibc and Node.js 22. The recorded runs used Node 22.16.0, Linux 5.15.120 and glibc 2.36. Each trial runs the real binding in a fresh process.

```sh
gh run download 46454420698 -R web-infra-dev/rspack -n bindings-x86_64-unknown-linux-gnu -D base
gh run download 46454438935 -R web-infra-dev/rspack -n bindings-x86_64-unknown-linux-gnu -D head
node verify.mjs
```

The CI Diff jobs checked out the two branch commits directly. The head commit's parent is the merge base. Both bindings were tested on the same Linux machine.

| Artifact | Commit built | Parent | SHA-256 of the extracted binding |
| --- | --- | --- | --- |
| [Main baseline](https://github.com/web-infra-dev/rspack/actions/runs/46454420698/artifacts/15396335957) | `77e9e3b8fc5355ed64a3841747a6d73c84520f76` | `84a9da489f631646424e2fd024523cf748d08924` | `7ca56bf8735c0f264f6e70cf900d7202e0640c0cbefa0f29f189c3d8776abbb0` |
| [Reviewed PR](https://github.com/web-infra-dev/rspack/actions/runs/46454438935/artifacts/15396031530) | `a81df4641c9b263f958ab14aff406c550f6c460a` | `77e9e3b8fc5355ed64a3841747a6d73c84520f76` | `e632bbf67835873b77b17f4595b30bab7cbf2fe1726945f15172492ef1a183da` |
