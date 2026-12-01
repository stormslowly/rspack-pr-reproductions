# Initial registration delays the first save in a large directory context

A loader registers a templates context, a missing generated dependency and a source input in a separate directory. The templates directory contains 4,096 or 16,384 empty subdirectories and no symlinks. The verifier saves the input as soon as the first asset appears and measures the interval until its contents change. It then makes five later saves per process, separated by 200 ms, and checks every emitted value. The aggregate timeout is 5 ms. The verifier runs base, head, head, base at each size with memory sampling disabled.

| Context subdirectories | First save on base, ms | First save on head, ms | Mean ratio |
| --- | --- | --- | --- |
| 4,096 | 129, 135 | 212, 210 | 1.60× |
| 16,384 | 473, 542 | 2,002, 1,990 | 3.93× |

For the same 16,384-directory fixtures, the ten later saves had median latencies of 62 ms on base and 57 ms on head. The first-save interval includes the initial watch registration. Each subdirectory discovered requests a watch, and each request rebuilds the alias map by visiting all physical-watch slots. With N directories, this pass alone visits on the order of N² slots. These end-to-end times include all registration work. [Watch before reading a directory](https://github.com/web-infra-dev/rspack/blob/aab1b64c5becba1c572b781e4af87cc632839e4d/crates/rspack_watcher/src/paths/scan.rs#L124-L131) · [Rebuilding the map](https://github.com/web-infra-dev/rspack/blob/aab1b64c5becba1c572b781e4af87cc632839e4d/crates/rspack_watcher/src/watch_event_source/mod.rs#L216-L223) · [Loop over physical slots](https://github.com/web-infra-dev/rspack/blob/aab1b64c5becba1c572b781e4af87cc632839e4d/crates/rspack_watcher/src/watch_event_source/state.rs#L218-L228)

A separate attribution check built the reviewed source twice with the same optimized CI profile and `DISABLE_PLUGIN=1`. In the diagnostic copy, only the alias-map refresh in `watch_context_subdirs` was omitted. The fixture contains no aliases and every save produced the expected output in both builds. At 16,384 directories the exact source took 1,905 and 1,919 ms for the first save. The diagnostic copy took 767 and 769 ms. This isolates the cost of the per-directory refresh in this fixture.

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
