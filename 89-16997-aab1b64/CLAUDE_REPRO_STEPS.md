# Unlinking a watched directory symlink stops rebuilds for its retained source file

A loader first adds `workspace` as a context dependency with `followSymlinks` enabled. The directory contains a symlink to the real source directory. On a later build the loader explicitly registers `source/entry.txt`. The verifier waits for an independent input edit to rebuild, unlinks `workspace/linked` on disk, waits for another successful rebuild, and edits the retained source.

| Outcome | Merge base | Reviewed head |
| --- | --- | --- |
| Source directory still covered after unlink | Yes | No |
| Asset after saving source from v1 to v2 | v2 | v1 |
| Asset after a separate input triggers a rebuild | v2 | v2 |

Both trials per revision agreed. The verifier inspects the CLI process's inotify table and reads the emitted asset. When notify removes the watch associated with the unlinked alias, the Rspack table still maps the real path to the same inode and slot. The reuse check accepts that cached entry. [Cached watch reuse](https://github.com/web-infra-dev/rspack/blob/aab1b64c5becba1c572b781e4af87cc632839e4d/crates/rspack_watcher/src/watch_event_source/state.rs#L381-L389)

## Run the comparison

Use a Rspack checkout at `af6c9858c63026e1de096a18545c843d1a075c6f` with its JavaScript packages built (`pnpm install --frozen-lockfile`, then `pnpm run build:js`). Both trials use that CLI. The PR changes are confined to Rust. From this case directory, download the two CI artifacts into sibling directories and run:

```sh
bash link.sh /absolute/path/to/rspack
gh run download 46626378335 -R web-infra-dev/rspack -n bindings-x86_64-unknown-linux-gnu -D ../base
gh run download 46701589499 -R web-infra-dev/rspack -n bindings-x86_64-unknown-linux-gnu -D ../head
node verify.mjs
```

The verifier also accepts the base and head `.node` paths as two arguments. It selects the binary with `NAPI_RS_NATIVE_LIBRARY_PATH` and checks the generated binding loader resolves that binary before running `rspack build --watch`.

Tested on Linux x86-64 (kernel 5.15.120, glibc 2.36) with Node.js 22.22.3. The CI Diff workflow checks out the PR head directly. The test merge `82374cc4812172e2fbafda42570b9c796f9f8b8c` has parents `af6c9858c63026e1de096a18545c843d1a075c6f` and `aab1b64c5becba1c572b781e4af87cc632839e4d`. The merge and head share Git tree `fffb6430c438c18d12675dd3f3d6b41c37b57ae9`. [PR build](https://github.com/web-infra-dev/rspack/actions/runs/46701589499/job/142836347908) · [Test merge](https://github.com/web-infra-dev/rspack/commit/82374cc4812172e2fbafda42570b9c796f9f8b8c)

| Extracted Linux binding | Revision | SHA-256 |
| --- | --- | --- |
| [Merge base](https://github.com/web-infra-dev/rspack/actions/runs/46626378335/artifacts/15477065726) | `af6c9858c63026e1de096a18545c843d1a075c6f` | `57574fdb25d49396d15be30c38687dd73d21533a9d7e6a0717b1005cf5886e92` |
| [Reviewed head](https://github.com/web-infra-dev/rspack/actions/runs/46701589499/artifacts/15515293332) | `aab1b64c5becba1c572b781e4af87cc632839e4d` | `7a00376fad0e40ec18132abd7a348820c722be2099d57297dc2f0920cf5e8e47` |
