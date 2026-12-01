# Removing a context containing a directory symlink also unwatches a retained source file

Enable `followSymlinks`. Register `source/entry.js` as a file dependency and `workspace` as a context. The context contains `workspace/linked-src`, a symlink to `source`. Remove only the context in the next watch call and wait for that call's registration marker. A subsequent write to the retained source file should produce a change.

| Observation | Merge base | PR |
| --- | --- | --- |
| Physical source directory watched during the first registration | Yes | Yes |
| Physical source directory still watched after the context is removed | Yes | No |
| Edit to the retained source file reported | Yes | No |
| Later edit to an independent registered file reported | Yes | Yes |

Both trials per revision agreed. The PR registers the symlink discovered in the context scan under its own path. Linux returns the same inotify descriptor for both names. Removing the context releases that descriptor while the file subscription still refers to the physical directory. [Installing the context subdirectory](https://github.com/web-infra-dev/rspack/blob/f500d0f7946c246464a4441e97566b6d8749d61c/crates/rspack_watcher/src/watch_event_source.rs#L650-L666) · [Releasing removed subdirectories](https://github.com/web-infra-dev/rspack/blob/f500d0f7946c246464a4441e97566b6d8749d61c/crates/rspack_watcher/src/watch_event_source.rs#L382-L388) · [inotify_add_watch(2)](https://man7.org/linux/man-pages/man2/inotify_add_watch.2.html)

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
