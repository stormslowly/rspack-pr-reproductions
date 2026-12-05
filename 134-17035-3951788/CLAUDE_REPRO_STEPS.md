# Bulk cleanup can hide a deleted input from its first file subscription

A loader reads an existing template and adds it as a file dependency for the first time. It already watches a different regular file in the same flat directory. Before the new subscription is registered, a cleanup deletes the template, followed by other generated files in that directory. The next bundle should pick up the missing template without a further edit. The compiler fixture holds the loader callback across the deletion, checks the real registration and reads the resulting bundle. No context or symlink is involved in the input directory.

| Compiler watcher on Linux x64 | Other files deleted after the template | Bundle before control edit |
| --- | ---: | --- |
| Watchpack | 1,024 | MISSING |
| PR #17035 public native watcher | 1,024 | MISSING |
| Downstream #17051 public native watcher | 1,023 | MISSING |
| Same downstream watcher | 1,024 | template |

The last trial produced stale output twice. A control edit to the entry then changed the output to MISSING both times. With no other deletions the downstream watcher also rebuilt correctly.

The existing removal history [clears recent records when it fills](https://github.com/web-infra-dev/rspack/blob/395178873d74988f9ab2990640f8ed9515688166/crates/rspack_watcher/src/directory_watcher.rs#L417-L427). This PR makes [late file attachment](https://github.com/web-infra-dev/rspack/blob/395178873d74988f9ab2990640f8ed9515688166/crates/rspack_watcher/src/directory_watcher.rs#L651-L659) depend on that history when the build starts after the initial scan. An empty lookup is then ambiguous. The exact-head probe checks that the original deletion was recorded before cleanup and that the record survives 1,023 additional deletions but disappears at 1,024. The legacy public scanner checks the registered file on disk.

## Reproduce

Use Node.js 22 on Linux and Rspack's pinned Rust toolchain. From the case directory run the following with three clean worktrees or reuse existing ones at these revisions.

```sh
repo="$HOME/git/rspack"
export RSPACK_BASE="$repo/.codex/worktrees/pr-17035-e903db4"
export RSPACK_HEAD="$repo/.codex/worktrees/pr-17035-3951788"
export RSPACK_WIRED="$repo/.codex/worktrees/pr-17051-eee9e59"
git -C "$repo" fetch origin 395178873d74988f9ab2990640f8ed9515688166 eee9e592278e83c7cd8bae34d422772aa3d07784
git -C "$repo" worktree add --detach "$RSPACK_BASE" e903db44117e602124a33cdf3220ceacbc3ed876
git -C "$repo" worktree add --detach "$RSPACK_HEAD" 395178873d74988f9ab2990640f8ed9515688166
git -C "$repo" worktree add --detach "$RSPACK_WIRED" eee9e592278e83c7cd8bae34d422772aa3d07784
export CARGO_PROFILE_DEV_DEBUG=0 CARGO_INCREMENTAL=0
node verify.mjs
```

The public Rust watchers on the merge base and PR head notify the consumer on both sides of the threshold. The PR head's new scanner and the downstream integrated watcher notify at 1,023 but miss at 1,024. The staged probe uses the real directory scan and subscription update. The public watcher and compiler use inotify.

For the compiler comparison use the matching JS sources for the CI builds. In a Rspack worktree at the downstream CI merge below, install the workspace dependencies, run `pnpm --dir packages/rspack run prepare` and `pnpm --dir packages/rspack exec rs lib --no-dts`, then set `RSPACK_CORE` to the absolute path of its packages/rspack directory. Both CI merges have identical packages/rspack sources.

```sh
gh run download 47485656626 -R web-infra-dev/rspack -n bindings-x86_64-unknown-linux-gnu -D .head-binding
gh run download 47485694695 -R web-infra-dev/rspack -n bindings-x86_64-unknown-linux-gnu -D .wired-binding
export RSPACK_BINDING="$PWD/.head-binding/rspack.linux-x64-gnu.node"
export NAPI_RS_NATIVE_LIBRARY_PATH="$RSPACK_BINDING"
node compiler.cjs watchpack 1024 MISSING
node compiler.cjs native 1024 MISSING
export RSPACK_BINDING="$PWD/.wired-binding/rspack.linux-x64-gnu.node"
export NAPI_RS_NATIVE_LIBRARY_PATH="$RSPACK_BINDING"
node compiler.cjs native 1023 MISSING
node compiler.cjs native 1024 template
```

The [#17035 CI build](https://github.com/web-infra-dev/rspack/actions/runs/47485656626/job/145566807773) tested merge 7d0bc3254bfb1420b8ef6d65adf189b67ac90d45 with parents 8299827a4211d9e0aa49056000634d6d0caa9498 and 395178873d74988f9ab2990640f8ed9515688166. The [#17051 CI build](https://github.com/web-infra-dev/rspack/actions/runs/47485694695/job/145566939364) tested merge 16cf823990a2294ef2635e57df6eddadd4ed97ec with parents 7d0bc3254bfb1420b8ef6d65adf189b67ac90d45 and eee9e592278e83c7cd8bae34d422772aa3d07784.
