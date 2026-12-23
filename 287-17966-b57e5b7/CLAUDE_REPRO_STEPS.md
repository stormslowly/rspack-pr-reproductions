# A Windows watch prevents renaming a parent directory

[Rspack #17966](https://github.com/web-infra-dev/rspack/pull/17966) opens separate directory handles below the Windows watch limit. The [previous planner](https://github.com/web-infra-dev/rspack/blob/d0b19fc840d5075e1ed640bf10b208eea8569a7d/crates/rspack_watcher/src/event_source/native.rs#L435-L453) used a recursive watch on an already watched ancestor. With the [new planner](https://github.com/web-infra-dev/rspack/blob/b57e5b72f9eb051a3e25b34be960be2f3936f4b1/crates/rspack_watcher/src/event_source/watch_plan.rs#L192-L196), the nested directory keeps its own handle.

Watch sibling.js and the context parent/ctx under the same root. Wait until parent/ctx/found.js appears in the snapshot. Rename parent to moved, check that the on-disk paths agree with the result, close the watcher and try the rename again. Both renames should succeed.

## Run on Windows

From this directory, pass two clean Rspack checkouts to Node. The driver checks both commit IDs, copies the probe to the dedicated watcher testing crate and removes it after the run. It succeeds only when the regression is reproduced.

```powershell
git clone --no-checkout https://github.com/web-infra-dev/rspack.git rspack
git -C rspack fetch origin pull/17966/head
git -C rspack worktree add --detach ../base d0b19fc840d5075e1ed640bf10b208eea8569a7d
git -C rspack worktree add --detach ../head b57e5b72f9eb051a3e25b34be960be2f3936f4b1
rustup toolchain install nightly-2026-11-13 --profile minimal --component rust-src
node verify.mjs base head
```

[Verified on GitHub Actions](https://github.com/stormslowly/rspack/actions/runs/51405239315/job/158834844945) with Windows Server 2025, Node v22.24.0, rustc 1.102.0-nightly (8eb778d04) and notify 9.0.0. The job used the two exact revisions above and ran the same driver from check17966.

| Revision | While watching | After close |
| --- | --- | --- |
| d0b19fc | Ok(()) | ok |
| b57e5b7 | PermissionDenied, Windows error 5 | ok |

Neither watcher reported an error. The operation that fails is the caller's filesystem rename.
