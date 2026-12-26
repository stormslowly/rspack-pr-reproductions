# A child scan skips the removal of a separately watched file

Register `ctx` as a context and `ctx/child/entry.js` as a file in one public Rust `FsWatcher::watch` call. Enable symlink following and polling. An async ignore predicate pauses the initial child scan on a sibling marker until the parent has subscribed to the child. The predicate always returns false. Move the child directory aside, replace it with a symlink to an empty directory, and release the scan.

The restart must keep the file subscription's initial missing check. The new guard aborts the nested scan and `ScanState::finish` marks it finished without running that check. Once the parent detaches the nested subscription, the file remains watched but has no previous record from which incremental scans can infer a deletion.

## Results

All three runs on Linux x86_64 gave the same result. The probe waits for four parent checks of the link target, verifies the file timestamp is null and the nested directory is gone, and checks that unwatch clears both indexes.

| Revision | File delete callback | Aggregated file deletion | Context change | File timestamp |
| --- | --- | --- | --- | --- |
| Merge base `f2dbf56ab1359a4be743a17cd032e8616d3ebacb` | 1 | 1 | Yes | Null |
| [PR #18310](https://github.com/web-infra-dev/rspack/pull/18310) at `aec16789a6655967628721147ae8b47c919868ab` | 0 | 0 | Yes | Null |

The expected result is one file deletion through each channel, as on the merge base. A consumer tracking removed files cannot recover the file path from a context change alone.

## Run

Use separate Rspack worktrees at the two commits above. From this directory run

```sh
node verify.mjs /path/to/base /path/to/head
```

Verified with Node.js 22.22.3, rustc 1.102.0-nightly (8eb778d04), Cargo 1.102.0-nightly (ede6cefea), and the workspace lockfile. The script builds the example in each worktree with its own target directory and asserts the observed difference. It uses the production polling scheduler without injected events or a JS binding.
