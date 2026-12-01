# Replacing a watched directory under the same name loses later edits

Register `src` as a directory context first. In a subsequent registration, add a missing `src/unresolved/entry.js` to upgrade its backend root to recursive. Verify that both versions watch a new sibling directory before the replacement. This order gives the baseline a deterministic recursive registration. Create the original and replacement directories before the watch so they have demonstrably different inodes. The test exercises two ways that generated source trees are replaced.

1. Also register `src/generated/entry.js` as a file dependency. Delete the old directory, wait for events in a separate control directory, and move the prepared replacement into the original path.
2. In a fresh process, rename a prepared nonempty directory over an existing empty `src/generated` in one filesystem operation. Only the enclosing directory context and the missing dependency refer to the tree.

In both cases, wait for another watch registration to succeed, clear the recorded events, and edit a pre-existing file in the replacement. Inspect its physical directory's inode in `/proc/self/fdinfo`.

| Observation | Merge base | Reviewed change |
| --- | --- | --- |
| New directory inode watched immediately and after another registration | Yes | No |
| Live edit delivers the file event and invalidates `src` | Yes | No |
| Editing the retained explicit dependency in the first case delivers its own event | Yes | No |
| Independent control edit and registration callbacks | Delivered, no errors | Delivered, no errors |

The implementation uses path membership to reuse a physical registration. In the first case a shallow reference survives deletion and allows acquisition to succeed before the new inode is watched. In the atomic case the path still exists when the removal is processed, and the recursive owner still lists it. [Physical reference reuse](https://github.com/web-infra-dev/rspack/blob/1eb9e4f821ce4aac26e65f6ec639dfdd3d503dca/crates/rspack_watcher/src/disk_watcher.rs#L247-L254) · [recursive ownership check](https://github.com/web-infra-dev/rspack/blob/1eb9e4f821ce4aac26e65f6ec639dfdd3d503dca/crates/rspack_watcher/src/disk_watcher.rs#L314-L325) · [removal handling](https://github.com/web-infra-dev/rspack/blob/1eb9e4f821ce4aac26e65f6ec639dfdd3d503dca/crates/rspack_watcher/src/disk_watcher.rs#L450-L475)

## Run the comparison

Use Linux x86-64 with glibc and Node.js 22. Each binding runs in a fresh Node process. The recorded runs used Node.js 22.16.0 on Linux 5.15. The verifier builds its fixture, calls the native binding and checks the live results.

From this case directory, download the two CI artifacts and run the verifier.

```sh
gh run download 44908894098 -R web-infra-dev/rspack -n bindings-x86_64-unknown-linux-gnu -D base
gh run download 45032869139 -R web-infra-dev/rspack -n bindings-x86_64-unknown-linux-gnu -D head
node verify.mjs
```

Existing artifacts can be passed as `node verify.mjs /path/to/base.node /path/to/head.node`.

| Build | Revision | Native binding SHA-256 |
| --- | --- | --- |
| [Merge base CI](https://github.com/web-infra-dev/rspack/actions/runs/44908894098) | `0350265fd086a7caf45f1b00796133e5a753153c` | `d90a1be51843e2deff825da25a284d65968e1e6cf15dd0dfcf5f170010a0505f` |
| [PR CI](https://github.com/web-infra-dev/rspack/actions/runs/45032869139/job/137240098206) | `37da9c1c219ff17a58f63e73d36036de072a18be` | `ed2db6b60e84c88629d235f7f0ff3c39e437aea7dcf95cc2b50e3fd98a3b89aa` |

PR CI built a test merge with parents `f2c72390841090fcd329112dc551b423400758d6` (base branch tip) and `1eb9e4f821ce4aac26e65f6ec639dfdd3d503dca` (reviewed PR head). The merge base is `0350265fd086a7caf45f1b00796133e5a753153c`. The test merge and reviewed head have identical Rust sources, Rust toolchain, Cargo manifests and Cargo lockfile. They differ in JavaScript tests and pnpm files. [Test merge](https://github.com/web-infra-dev/rspack/commit/37da9c1c219ff17a58f63e73d36036de072a18be) · [reviewed changes](https://github.com/web-infra-dev/rspack/pull/16803/files)

## Verified on PR 16997

Both variants reproduced on [#16997](https://github.com/web-infra-dev/rspack/pull/16997). The base watched the replacement inode and delivered edits from it. The PR kept the replacement inode unwatched even after another successful registration. The explicit file and its context missed edits in the delete/recreate variant. In the atomic rename variant the context missed the edit. Both builds delivered independent control edits and reported no errors. [Path and mode reuse](https://github.com/web-infra-dev/rspack/blob/f500d0f7946c246464a4441e97566b6d8749d61c/crates/rspack_watcher/src/watch_event_source.rs#L192-L196) · [Context membership check](https://github.com/web-infra-dev/rspack/blob/f500d0f7946c246464a4441e97566b6d8749d61c/crates/rspack_watcher/src/watch_event_source.rs#L650-L655)

Run from this case directory.

```sh
gh run download 46626378624 -R web-infra-dev/rspack -n bindings-x86_64-unknown-linux-gnu -D base-16997
gh run download 46661703434 -R web-infra-dev/rspack -n bindings-x86_64-unknown-linux-gnu -D head-16997
node verify.mjs base-16997/rspack.linux-x64-gnu.node head-16997/rspack.linux-x64-gnu.node
```

Tested on Linux x86-64 with glibc 2.36, kernel 5.15.120 and Node.js 22.16.0. The baseline is the merge base `af6c9858c63026e1de096a18545c843d1a075c6f`. PR CI checked out `ea22bd2a1b0155a2897132cae09e2563107333c9`. Its parents are the baseline and the reviewed head `f500d0f7946c246464a4441e97566b6d8749d61c`, in that order. The test merge and head have the same Git tree `3479bd997196f61862de07556e39c76fe340f1ed`. [CI checkout](https://github.com/web-infra-dev/rspack/actions/runs/46661703434/job/142693644348)

| CI binding | SHA-256 of the extracted file |
| --- | --- |
| [Merge base](https://github.com/web-infra-dev/rspack/actions/runs/46626378624/artifacts/15476520475) | `a036f6105d5896cf675669d3e3004aaf4228edd2c07eb7da7636fa4b656954a8` |
| [Reviewed change](https://github.com/web-infra-dev/rspack/actions/runs/46661703434/artifacts/15496190989) | `f9bc5b0faac32e4c4c967144c7b737e5f6a547970be4571c4c7c24076fb1043e` |
