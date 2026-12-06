# A context change triggers a rebuild but its timestamp still validates a stale manifest

A plugin watches a templates directory and emits a manifest of its HTML files. It caches the result of reading the directory, and on subsequent compilations reads it again if the context safe time is at or after the last read. The driver deletes page.html after the plugin reads the directory but before the initial watch registration. The remaining file is deliberately aged. No path aliases, symlinks or injected watcher events are involved.

## Observations on Linux x64

| Revision and public compiler | Was the directory marked modified on the automatic rebuild? | Second manifest |
| --- | --- | --- |
| Merge base e903db4411 | yes | EMPTY |
| PR head dd718ede7c (legacy entry point) | yes | EMPTY |
| Previous integration 6a028c7927 | yes | EMPTY |
| Current integration 8c8d7d7db9 | yes | page.html |

On the current integration the plugin's previous read began at 1796542904311 ms. The automatic rebuild reported safeTime 1796542844298 ms for the modified directory. The cached manifest therefore still included the deleted file. Adding a new HTML file instead advanced safeTime on every revision. A further live addition refreshed the manifest on all four. Watchpack did not automatically rebuild for the initial deletion during the observation interval, and picked up the later live addition. [Compiler run and timestamp values](https://github.com/stormslowly/rspack/actions/runs/47624069540/job/146001436369)

The [explicit context scan](https://github.com/web-infra-dev/rspack/blob/dd718ede7c40d935aae9234e1638104a1169af5d/crates/rspack_watcher/src/scan/directory.rs#L415-L428) uses the directory mtime to emit a change without recording that observed safe time for the snapshot. No remaining child's timestamp covers the deletion. The [snapshot](https://github.com/web-infra-dev/rspack/blob/dd718ede7c40d935aae9234e1638104a1169af5d/crates/rspack_watcher/src/subscriptions.rs#L381-L393) then reflects the old child. The [integrating branch](https://github.com/web-infra-dev/rspack/blob/8c8d7d7db98cb6f62a1d30ed79e7ae4bde5c61dc/crates/rspack_watcher/src/events.rs#L289-L297) no longer timestamps a scan notification as a live disk event. The Rust probe on the PR head exercises its scanner and snapshot directly. It checks both the emitted context change and the safe time; the public probes also wait for the aggregate notification before taking their snapshots.

## Run the exact Rust comparison

Use Linux, Node.js 22 and Rspack's pinned Rust toolchain. Use the following separate worktrees or reuse clean ones at the exact commits.

```sh
repo="$HOME/git/rspack"
export RSPACK_BASE="$repo/.codex/worktrees/pr-17035-e903db4"
export RSPACK_HEAD="$repo/.codex/worktrees/pr-17035-dd718ed"
export RSPACK_WIRED="$repo/.codex/worktrees/pr-17051-8c8d7d7"
git -C "$repo" fetch origin dd718ede7c40d935aae9234e1638104a1169af5d 8c8d7d7db98cb6f62a1d30ed79e7ae4bde5c61dc
git -C "$repo" worktree add --detach "$RSPACK_BASE" e903db44117e602124a33cdf3220ceacbc3ed876
git -C "$repo" worktree add --detach "$RSPACK_HEAD" dd718ede7c40d935aae9234e1638104a1169af5d
git -C "$repo" worktree add --detach "$RSPACK_WIRED" 8c8d7d7db98cb6f62a1d30ed79e7ae4bde5c61dc
export CARGO_PROFILE_DEV_DEBUG=0 CARGO_INCREMENTAL=0
node verify.mjs
```

The removal and addition probes both report true (fresh snapshots) on the merge base and PR's public FsWatcher. On the PR's new scanner and the current integrated public watcher they report false for removal and true for addition.

## Run the compiler comparison

Set RSPACK_CORE to the absolute packages/rspack directory built from the integrated CI checkout. Install the workspace dependencies there and run `pnpm --dir packages/rspack run prepare` followed by `pnpm --dir packages/rspack exec rs lib --no-dts`. The comparison uses the same JS runtime and switches the native library in separate processes.

```sh
for spec in 'base 47363901791 EMPTY' 'head 47612417144 EMPTY' 'previous 47601140804 EMPTY' 'wired 47612443315 page.html'; do
  set -- $spec
  gh run download "$2" -R web-infra-dev/rspack -n bindings-x86_64-unknown-linux-gnu -D ".$1"
  export RSPACK_BINDING="$PWD/.$1/rspack.linux-x64-gnu.node"
  export NAPI_RS_NATIVE_LIBRARY_PATH="$RSPACK_BINDING"
  node compiler.cjs native delete "$3"
  node compiler.cjs native add new.html,page.html
done
node compiler.cjs watchpack delete observe
```

| Artifact | Tested checkout | Parents of CI merge |
| --- | --- | --- |
| [Base](https://github.com/web-infra-dev/rspack/actions/runs/47363901791) | e903db44117e602124a33cdf3220ceacbc3ed876 | push build |
| [PR head](https://github.com/web-infra-dev/rspack/actions/runs/47612417144/job/145964968565) | fad6224e295a78aaaecf4abfde186f693bf5f981 | 5a3567bb9fe113882d4552693c9094ec4c906061 and dd718ede7c40d935aae9234e1638104a1169af5d |
| [Previous integration](https://github.com/web-infra-dev/rspack/actions/runs/47601140804) | 77ad013c2cc63900fb8f3251d5c2a7c58a2bbdf9 | 1336e95a86946a66e636675c92b9a83e93a46bb6 and 6a028c7927cea1e1a8c7eea30af8e8c122d81f39 |
| [Current integration](https://github.com/web-infra-dev/rspack/actions/runs/47612443315/job/145965045493) | 6e3578e2cf1cb25c78978be6a555a9c9c6899760 | fad6224e295a78aaaecf4abfde186f693bf5f981 and 8c8d7d7db98cb6f62a1d30ed79e7ae4bde5c61dc |
