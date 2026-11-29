# Withdrawing absent directory dependencies delays the next watch notification

A plugin watches a set of optional package directories and a separate set of existing package directories. A configuration change removes the optional directories from the next build's context dependencies. None of the retained directories is inside a withdrawn path.

The verifier creates the retained directories on disk, registers both sets as directory dependencies and waits for every absent directory to be reported as removed. It then withdraws all the absent directories in one watch update and subscribes to an existing marker file. The timed interval starts at the watch call and ends at the aggregate change for that marker, with a 5 ms aggregation timeout on every backend. After timing, the verifier writes a real file into a retained directory and requires a change for that directory.

Each cell below is the median of three isolated Linux processes. Each implementation runs first, second and third once at each size.

| Withdrawn | Retained | Rspack merge base | Rspack PR | Watchpack 2.6.4 |
| ---: | ---: | ---: | ---: | ---: |
| 256 | 256 | 8.70 ms | 21.64 ms | 6.96 ms |
| 1,024 | 1,024 | 11.52 ms | 190.72 ms | 9.97 ms |

The PR calls `remove_file_times_under` for each previously absent directory being withdrawn. After walking the recorded subtree, that function walks the entire set of retained directory subscriptions to find ones underneath the removed root. With R withdrawn and K unrelated retained directory dependencies, it does R × K prefix checks even when every withdrawn subtree is empty. Watchpack reconciles the directory subscriptions in a single pass and closes each unneeded subscription. [Withdrawal call](https://github.com/web-infra-dev/rspack/blob/ae6142f2265fb51828d8d4b941182d8357fcfd69/crates/rspack_watcher/src/paths/entries.rs#L104-L114) · [Retained-directory scan](https://github.com/web-infra-dev/rspack/blob/ae6142f2265fb51828d8d4b941182d8357fcfd69/crates/rspack_watcher/src/paths.rs#L269-L275) · [Watchpack subscription update](https://github.com/webpack/watchpack/blob/v2.6.4/lib/index.js#L423-L444)

## Repeat

Run from this directory on Linux x86-64 with glibc and Node.js 22.

```sh
npm install --no-save --package-lock=false --ignore-scripts watchpack@2.6.4
gh run download 45994103736 -R web-infra-dev/rspack -n bindings-x86_64-unknown-linux-gnu -D base
gh run download 46261692498 -R web-infra-dev/rspack -n bindings-x86_64-unknown-linux-gnu -D head
node verify.mjs base/rspack.linux-x64-gnu.node head/rspack.linux-x64-gnu.node
```

To hold the number of withdrawals fixed and vary the number of retained directories, use `node verify.mjs --one head/rspack.linux-x64-gnu.node 1024 256`. Each run creates a fresh filesystem tree.

The control is merge base `15ba844c2da0d8ff0ebbcd0e54fe929b06ab3de2`. The candidate is CI test merge `fd73886afaa6ce9d969ee9d0fa965b94c145906c`, whose parents are `d5c46486f85eaadaf6c542446814e485a4023f98` and reviewed head `ae6142f2265fb51828d8d4b941182d8357fcfd69`. Its watcher sources match the PR head. The run used Node.js 22.22.3 and Watchpack 2.6.4. [Control build](https://github.com/web-infra-dev/rspack/actions/runs/45994103736/job/140489248131) · [Candidate build](https://github.com/web-infra-dev/rspack/actions/runs/46261692498/job/141342750425)
