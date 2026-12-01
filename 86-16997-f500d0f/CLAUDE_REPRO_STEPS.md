# Moving a generated tree hides the creation of a missing dependency

A generator creates `project/generated/modules` while Rspack is watching for the missing `entry.js` inside it. The test waits until inotify covers `modules` and an independent live edit is delivered. It then moves `generated` aside, makes a replacement tree at the same path and writes `entry.js`. The missing dependency should appear in the next batch of changes.

| Observation | Merge base | PR |
| --- | --- | --- |
| Stable project directory still watched after the empty subtree appears | Yes | No |
| Replacement `modules` directory watched | Yes | No |
| Creation of the missing `entry.js` reported | Yes | No |
| Later edit to an independent registered file reported | Yes | Yes |

Both trials per revision agreed. The verifier reads the process's kernel watch table to check directory inodes and uses real filesystem operations and the native binding's aggregate callback.

The PR moves the last subscription from the stable ancestor onto the existing descendant. Moving a directory above that descendant leaves the watch attached to the moved tree. The replacement at the original location has no coverage. [Anchor refcount change](https://github.com/web-infra-dev/rspack/blob/f500d0f7946c246464a4441e97566b6d8749d61c/crates/rspack_watcher/src/watch_event_source.rs#L421-L433)

## Repeat the comparison

Run from this case directory.

```sh
gh run download 46626378624 -R web-infra-dev/rspack -n bindings-x86_64-unknown-linux-gnu -D base
gh run download 46661703434 -R web-infra-dev/rspack -n bindings-x86_64-unknown-linux-gnu -D head
node verify.mjs
```

Tested on Linux x86-64 with glibc 2.36, kernel 5.15.120 and Node.js 22.16.0. The baseline is the merge base `af6c9858c63026e1de096a18545c843d1a075c6f`. PR CI checked out `ea22bd2a1b0155a2897132cae09e2563107333c9`. Its parents are the baseline and the reviewed head `f500d0f7946c246464a4441e97566b6d8749d61c`, in that order. The test merge and head have the same Git tree `3479bd997196f61862de07556e39c76fe340f1ed`. [CI checkout](https://github.com/web-infra-dev/rspack/actions/runs/46661703434/job/142693644348)

| CI binding | SHA-256 of the extracted file |
| --- | --- |
| [Merge base](https://github.com/web-infra-dev/rspack/actions/runs/46626378624/artifacts/15476520475) | `a036f6105d5896cf675669d3e3004aaf4228edd2c07eb7da7636fa4b656954a8` |
| [Reviewed change](https://github.com/web-infra-dev/rspack/actions/runs/46661703434/artifacts/15496190989) | `f9bc5b0faac32e4c4c967144c7b737e5f6a547970be4571c4c7c24076fb1043e` |
