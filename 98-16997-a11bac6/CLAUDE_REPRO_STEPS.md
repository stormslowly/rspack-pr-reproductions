# Unlinking a doubly aliased child fails to invalidate a directory manifest

The fixture contains a directory symlink `context -> real`. A child entry `real/sub` and an independent symlink `other-name` both point to another directory. The loader first registers `real/keep.js` and the missing `real/sub/optional.js`. A later build adds `context` as a directory dependency and `other-name/optional.js` as a missing dependency. The loader emits the names it finds under `context`. Symlink following during context scans is disabled.

Unlink `real/sub` after a marker rebuild confirms the subscriptions are active. The child disappears immediately from the filesystem. Its removal should also disappear from the emitted manifest. Finally add an ordinary sibling within the same retained context.

| Observation | Merge base | Reviewed head |
| --- | --- | --- |
| Manifest after unlinking the child | Child absent | Child still listed |
| Manifest after creating an ordinary sibling | Child absent, sibling present | Child absent, sibling present |

Both trials per revision agreed. A separate native-callback check received the `context/sub` removal on the base. On the head, only an independent marker was delivered. The exact-path alias entry returns early, so the parent directory's logical names never contribute `context/sub` to this event. [Alias expansion](https://github.com/web-infra-dev/rspack/blob/a11bac675ed92c0dfe2f2db1e2256560944ca052/crates/rspack_watcher/src/watch_event_source/state.rs#L269-L288)

A diagnostic local build included the parent-projected child paths in the exact-match result. The manifest updated on the unlink in both trials. The exact local source kept the deleted entry in both trials.

## Run the comparison

Build the JavaScript packages of a Rspack checkout at `af6c9858c63026e1de096a18545c843d1a075c6f` using `pnpm install --frozen-lockfile` and `pnpm run build:js`. Both trials use that CLI. Run these commands from this case directory:

```sh
bash link.sh /absolute/path/to/rspack
gh run download 46626378335 -R web-infra-dev/rspack -n bindings-x86_64-unknown-linux-gnu -D ../base
gh run download 46724377188 -R web-infra-dev/rspack -n bindings-x86_64-unknown-linux-gnu -D ../head
node verify.mjs
```

The script selects the native binary with `NAPI_RS_NATIVE_LIBRARY_PATH`, checks its identity and runs `rspack build --watch` through npm.

The trials used Linux x86-64, kernel 5.15.120, glibc 2.36 and Node.js 22.22.3. CI Diff built both source revisions directly. GitHub's test merge `2e6bf44a935ac1f0d6031e3fc474dcf8cb8d75fa` has parents `af6c9858c63026e1de096a18545c843d1a075c6f` and `a11bac675ed92c0dfe2f2db1e2256560944ca052`. It shares Git tree `3c2d0d8410596405ba4f3995beeae40fe95b3958` with the head. [Reviewed CI build](https://github.com/web-infra-dev/rspack/actions/runs/46724377188/job/142918161850) · [Test merge](https://github.com/web-infra-dev/rspack/commit/2e6bf44a935ac1f0d6031e3fc474dcf8cb8d75fa)

| Extracted binding | Revision | SHA-256 |
| --- | --- | --- |
| [Merge base](https://github.com/web-infra-dev/rspack/actions/runs/46626378335/artifacts/15477065726) | `af6c9858c63026e1de096a18545c843d1a075c6f` | `57574fdb25d49396d15be30c38687dd73d21533a9d7e6a0717b1005cf5886e92` |
| [Reviewed head](https://github.com/web-infra-dev/rspack/actions/runs/46724377188/artifacts/15528191869) | `a11bac675ed92c0dfe2f2db1e2256560944ca052` | `6c9675710283bcacbf481a3adb583fe67c6246c41af00372f61f43d35332ca16` |
