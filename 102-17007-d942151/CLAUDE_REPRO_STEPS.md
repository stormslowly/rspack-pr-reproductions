# A generated directory can remain unwatched after a successful retry

Register the missing dependency `project/generated/optional.js` while its directory exists. A generator moves the directory away between the analyzer's check and the operating system watch registration. The test shim performs that single real rename just before calling the original `inotify_add_watch`. The kernel returns the error. The fixture has a separate, already watched control directory.

Both versions subsequently complete a watch request that adds an unrelated control file while retaining the missing dependency. Move the same generated directory back with `optional.js` inside, then edit the independent control.

| Observation | Merge base | PR #17007 |
| --- | --- | --- |
| First attempt to register the directory that moved | Reports a missing path | Continues with the batch |
| Next registration completes | Yes | Yes |
| Nearest existing ancestor has an inotify watch after the retry | Yes | No |
| Restored optional module appears in the aggregate callback | Yes | No |
| Independent edit reported | Yes | Yes |

The baseline invalidates its cached directory selection when registration fails. The PR catches the missing-path error inside the installer. On a later watch call the analyzer reuses the vanished directory, installation skips it again, and the parent has no watch to detect the generated tree's return. [Directory selection](https://github.com/web-infra-dev/rspack/blob/d94215103e3a6585e019ebc50515864b9c4fdd8b/crates/rspack_watcher/src/analyzer/directories.rs#L48-L71) · [Missing-path handling](https://github.com/web-infra-dev/rspack/blob/d94215103e3a6585e019ebc50515864b9c4fdd8b/crates/rspack_watcher/src/disk_watcher.rs#L186-L199) · [Cache invalidation](https://github.com/web-infra-dev/rspack/blob/d94215103e3a6585e019ebc50515864b9c4fdd8b/crates/rspack_watcher/src/lib.rs#L462-L466)

## Reproduce on Linux

Use Linux with inotify, Node.js 22 and a C compiler. With the binaries prepared as described in the root index, run the following command from this directory. The verifier creates an isolated fixture for each process and checks both the kernel's watch list and native watch callbacks. [Linux binaries, revisions and setup](../README.md#repeating-the-pr-17007-comparisons)

```sh
node verify.mjs ../base-17007/rspack.linux-x64-gnu.node ../head-17007/rspack.linux-x64-gnu.node
```

Three paired runs of the exact merge base `76104e68ee5c1147adacc7f2033fcc8a51954368` and head `d94215103e3a6585e019ebc50515864b9c4fdd8b` agreed. The optimized CI pair produced the same result. The CI control was `84628c28a3a19bcc82a431ad80a49301965305d7`, which differs from the merge base only in four documentation files. Linux 5.15.120, glibc 2.36 and Node.js 22.22.3 were used throughout.
