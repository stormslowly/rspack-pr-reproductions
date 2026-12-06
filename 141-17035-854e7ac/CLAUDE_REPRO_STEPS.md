# A deletion one directory below a recursive context can leave its manifest cache valid

The plugin subscribes only to the templates directory and caches a list of HTML files. During the first build, before the plugin reads the list, the driver updates an existing keep.txt in the root. After the read but before watch registration it deletes page.html. That first write ensures the root has a real change to deliver; it precedes the cache read and cannot validate the subsequent deletion. The direct case deletes templates/page.html; the nested case deletes templates/sub/page.html. No symlinks or path aliases are involved.

| Public watcher / scanner on Linux | Direct deletion | Deletion in sub |
| --- | --- | --- |
| Merge base e903db4411, public watcher | fresh | fresh |
| PR head 854e7aceae, public legacy watcher | fresh | fresh |
| Same PR, new directory scanner | fresh | stale |
| Integrated watcher 3a3cc7d4ca | fresh | stale |

Here fresh means the reported root context safe time is at or after the manifest was read. Both public watcher trials require an aggregate notification naming the root. A synthetic replay of events is not used. The scanner probe calls the production subscription and tree scan on a real directory tree.

The scanner [only requests a directory's own mtime for explicit subscriptions](https://github.com/web-infra-dev/rspack/blob/854e7aceae892d97fc8ad638d0005a20042a8c23/crates/rspack_watcher/src/scan/directory.rs#L335-L343). For an implicitly watched child, that [leaves dir_mtime empty](https://github.com/web-infra-dev/rspack/blob/854e7aceae892d97fc8ad638d0005a20042a8c23/crates/rspack_watcher/src/scan/fs.rs#L129-L137), so [the new timestamp-recording logic](https://github.com/web-infra-dev/rspack/blob/854e7aceae892d97fc8ad638d0005a20042a8c23/crates/rspack_watcher/src/scan/directory.rs#L415-L430) never sees the newer child-directory mtime. The parent directory entry list did not change. A cache keyed by the root safe time can reuse its stale list on the automatic rebuild.

The integrated compiler marked the root modified but reported a safe time 291 ms before the plugin read. Its automatic rebuild emitted page.html a second time. The same fixture with the template directly under the subscribed root emitted EMPTY. The merge-base native compiler emitted EMPTY for both layouts. Watchpack retained page.html for the nested deletion as well.

## Run the exact Rust comparison

Use Linux, Node.js 22 and Rspack's pinned Rust toolchain. Use the following separate worktrees or reuse clean ones at the exact commits.

```sh
repo="$HOME/git/rspack"
export RSPACK_BASE="$repo/.codex/worktrees/pr-17035-e903db4"
export RSPACK_HEAD="$repo/.codex/worktrees/pr-17035-854e7ac"
export RSPACK_WIRED="$repo/.codex/worktrees/pr-17051-3a3cc7d"
git -C "$repo" fetch origin 854e7aceae892d97fc8ad638d0005a20042a8c23 3a3cc7d4cadebde5567e462524ee503bd88ec660
git -C "$repo" worktree add --detach "$RSPACK_BASE" e903db44117e602124a33cdf3220ceacbc3ed876
git -C "$repo" worktree add --detach "$RSPACK_HEAD" 854e7aceae892d97fc8ad638d0005a20042a8c23
git -C "$repo" worktree add --detach "$RSPACK_WIRED" 3a3cc7d4cadebde5567e462524ee503bd88ec660
export CARGO_PROFILE_DEV_DEBUG=0 CARGO_INCREMENTAL=0
node verify.mjs
```

## Run the compiler comparison

Set RSPACK_CORE to the absolute packages/rspack directory built from the integrated CI checkout. Install the workspace dependencies there and run `pnpm --dir packages/rspack run prepare` followed by `pnpm --dir packages/rspack exec rs lib --no-dts`. The comparison uses the same JS runtime and switches the native library in separate processes.

```sh
for spec in 'base 47363901791 EMPTY' 'head 47648787856 EMPTY' 'wired 47648833124 page.html'; do
  set -- $spec
  gh run download "$2" -R web-infra-dev/rspack -n bindings-x86_64-unknown-linux-gnu -D ".$1"
  export RSPACK_BINDING="$PWD/.$1/rspack.linux-x64-gnu.node"
  export NAPI_RS_NATIVE_LIBRARY_PATH="$RSPACK_BINDING"
  node compiler.cjs native direct EMPTY
  node compiler.cjs native nested "$3"
done
node compiler.cjs watchpack nested observe
```

The cache checks compiler.contextTimestamps at processAssets. The log includes the cache read time, the root's safeTime and its membership in compiler.modifiedFiles, followed by the emitted manifests. The final control creates control.txt directly under the watched root and should yield EMPTY without changing the nested directory again. [Linux compiler comparison](https://github.com/stormslowly/rspack/actions/runs/47650499682/job/146085208138)

The [base CI run](https://github.com/web-infra-dev/rspack/actions/runs/47363901791) used e903db44117e602124a33cdf3220ceacbc3ed876. The [PR CI run](https://github.com/web-infra-dev/rspack/actions/runs/47648787856) tested merge e0801e21d99f028462cd481b4ed3a188466855b9 with parents 07910a8f1b5f12847e101d390269b9a0a58075c3 and 854e7aceae892d97fc8ad638d0005a20042a8c23. The [integrated CI run](https://github.com/web-infra-dev/rspack/actions/runs/47648833124) tested merge aba00f3aa7f472b77bae7d1fb46ef55eacfdbab8 with parents e0801e21d99f028462cd481b4ed3a188466855b9 and 3a3cc7d4cadebde5567e462524ee503bd88ec660.
