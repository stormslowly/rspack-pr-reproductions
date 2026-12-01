# Registering explicit files in distinct directories repeatedly searches occupied watch slots

The Linux verifier creates one aged source file per directory. It registers all files plus one fresh control file through the real `NativeWatcher`, measures the time from `watch()` to the control file's aggregate callback, and checks the inotify table covers every source directory. Editing the last source must produce another callback. The timed trial has no directory-context subscriptions. Fixture creation, inspecting the kernel watch table, the final edit and teardown are outside the measured interval.

| Distinct registered file parents | Base, ms | Head, ms | Previous implementation `11c0000`, ms | Head / base |
| --- | --- | --- | --- | --- |
| 4,096 | 127, 128 | 146, 147 | 137, 138 | 1.15× |
| 32,768 | 1,032, 1,029 | 2,050, 2,053 | 1,152, 1,147 | 1.99× |

All requested watches and final file edits were observed. During initial registration each slot is occupied until the next slot is appended. Searching from the beginning for every new directory visits N(N−1)/2 occupied entries for N insertions. This input exercises the allocator without the per-subdirectory alias-map refresh used when scanning a context. [Slot allocation](https://github.com/web-infra-dev/rspack/blob/aab1b64c5becba1c572b781e4af87cc632839e4d/crates/rspack_watcher/src/watch_event_source/state.rs#L274-L282)

Two additional local builds of the reviewed source used the same optimized CI profile and `DISABLE_PLUGIN=1`. The diagnostic build used the existing append branch for every insertion. The source workload has no vacant slots, so both builds assign the same slot numbers. At 32,768 files the exact source took 2,115 and 2,147 ms. The diagnostic build took 1,217 and 1,247 ms. Both installed all 32,768 watches and delivered the subsequent edit. Run `node verify.mjs --trial /absolute/path/to/binding.node 32768 files` for a single trial.

A separate positive control uses 1,024 sibling directories and a single missing dependency below a different child of their parent. The base installed inotify watches on all 1,024 siblings. The reviewed head installed zero watches on the siblings and reported the new dependency when its directory tree was created. The base reported it as well.

## Run the comparison

Run from this case directory on Linux x86-64 with glibc and Node.js 22. The default comparison needs capacity for 32,768 temporary watched directories and one control directory.

```sh
gh run download 46626378335 -R web-infra-dev/rspack -n bindings-x86_64-unknown-linux-gnu -D ../base
gh run download 46701589499 -R web-infra-dev/rspack -n bindings-x86_64-unknown-linux-gnu -D ../head
node verify.mjs
```

To include the previous implementation as the third comparator:

```sh
gh run download 46689500006 -R web-infra-dev/rspack -n bindings-x86_64-unknown-linux-gnu -D ../previous
node verify.mjs ../base/rspack.linux-x64-gnu.node ../head/rspack.linux-x64-gnu.node ../previous/rspack.linux-x64-gnu.node
```

The previous build is `11c00002182894e8b85ecff86eb9dc43a6270e9c`. Its extracted SHA-256 is `f22c2cac7e8fb03498d875f8b8c307c728363dc137e152b1c5132be2d00f8e15`. [Previous CI artifact](https://github.com/web-infra-dev/rspack/actions/runs/46689500006/artifacts/15511257674)

Tested on Linux x86-64 (kernel 5.15.120, glibc 2.36) with Node.js 22.22.3. The CI Diff workflow checks out the PR head directly. The test merge `82374cc4812172e2fbafda42570b9c796f9f8b8c` has parents `af6c9858c63026e1de096a18545c843d1a075c6f` and `aab1b64c5becba1c572b781e4af87cc632839e4d`. The merge and head share Git tree `fffb6430c438c18d12675dd3f3d6b41c37b57ae9`. [PR build](https://github.com/web-infra-dev/rspack/actions/runs/46701589499/job/142836347908) · [Test merge](https://github.com/web-infra-dev/rspack/commit/82374cc4812172e2fbafda42570b9c796f9f8b8c)

| Extracted Linux binding | Revision | SHA-256 |
| --- | --- | --- |
| [Merge base](https://github.com/web-infra-dev/rspack/actions/runs/46626378335/artifacts/15477065726) | `af6c9858c63026e1de096a18545c843d1a075c6f` | `57574fdb25d49396d15be30c38687dd73d21533a9d7e6a0717b1005cf5886e92` |
| [Reviewed head](https://github.com/web-infra-dev/rspack/actions/runs/46701589499/artifacts/15515293332) | `aab1b64c5becba1c572b781e4af87cc632839e4d` | `7a00376fad0e40ec18132abd7a348820c722be2099d57297dc2f0920cf5e8e47` |
