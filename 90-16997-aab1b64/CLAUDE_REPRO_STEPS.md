# Switching directory dependencies at the inotify limit rejects a final set that fits

A loader starts with one context containing eight subdirectories. On the next build it replaces that context with three sibling contexts. After the initial registration the verifier sets a private inotify watch limit of 12, waits for the build to emit its new configuration, and writes an input in one of the new contexts. The emitted asset should change from v1 to v2.

| Outcome | Merge base | Reviewed head |
| --- | --- | --- |
| Initial watches, including source and control | 4 | 12 |
| Switch to three contexts | Succeeds | Reports `OS file watch limit reached` |
| Asset after editing the new context | v2 | v1 |
| Fresh watch of the same three contexts in the same quota | 6 watches, next edit delivered | 6 watches, next edit delivered |

Both trials per revision agreed. Explicit subscriptions are installed before the obsolete subdirectory references of the withdrawn context are released. The error returns before context reconciliation runs. [Installing and returning on error](https://github.com/web-infra-dev/rspack/blob/aab1b64c5becba1c572b781e4af87cc632839e4d/crates/rspack_watcher/src/watch_event_source/mod.rs#L510-L512) · [Order of reconciliation](https://github.com/web-infra-dev/rspack/blob/aab1b64c5becba1c572b781e4af87cc632839e4d/crates/rspack_watcher/src/lib.rs#L452-L465)

The verifier requires util-linux `unshare` and unprivileged user namespaces. It checks the child is in a different user namespace before setting its 12-watch limit.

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
