# Nested deletion after directory discovery can leave the initial context snapshot stale

A plugin reads an HTML manifest under templates/sub and subscribes to templates. A separate watched root has 600 entries and a slow ignore predicate that accepts every path. This extends the normal interval between discovery of sub and the installation of its Linux inotify watch. A timer deletes sub/page.html during that interval. The fixture checks the real inotify watch descriptors in /proc/self/fdinfo at deletion time.

An earlier edit to templates/keep.txt precedes the plugin's read and triggers an automatic rebuild. In the integrated native watcher the root is marked modified, but its safeTime still predates the read. The cache consequently re-emits page.html. A later control write directly under templates causes it to emit EMPTY. The during case produced this outcome twice; the child had no inotify watch at deletion time in both runs. Moving just the deletion to before registration yields EMPTY on the automatic rebuild. The merge base and the PR's legacy public entry point produce EMPTY in the during case. [Compiler comparison on Linux](https://github.com/stormslowly/rspack/actions/runs/47666981185/job/146137104436)

The new [child scan](https://github.com/web-infra-dev/rspack/blob/f4df82782b9c198a0a8a4f2d92b0ffd49e0bb28c/crates/rspack_watcher/src/scan/directory.rs#L343-L358) reuses the mtime obtained by the parent, before the [child watch is installed](https://github.com/web-infra-dev/rspack/blob/f4df82782b9c198a0a8a4f2d92b0ffd49e0bb28c/crates/rspack_watcher/src/scan/mod.rs#L259-L275). The later directory listing has no page.html and the earlier mtime does not account for its disappearance. Unlike case 141, a deletion completed before the parent reads the child metadata is handled by this revision.

The Rust verifier tests two real directories on disk. In its exact-head scanner probe, the watch hook removes the page at child watch installation. The public Rust probes use normal watch registration, a timer, and a slow sibling scan. In the during case the merge base and the PR public watcher have a fresh root timestamp, the PR new scanner and current integrated public watcher have a stale timestamp. All four have a fresh timestamp in the before case. A separate Watchpack compiler trial also retained page.html, but its child watch was already installed at deletion time.

## Run the exact Rust comparison

Use Linux, Node.js 22 and Rspack's pinned Rust toolchain. Use the following separate worktrees or reuse clean ones at the exact commits.

```sh
repo="$HOME/git/rspack"
export RSPACK_BASE="$repo/.codex/worktrees/pr-17035-e903db4"
export RSPACK_HEAD="$repo/.codex/worktrees/pr-17035-f4df827"
export RSPACK_WIRED="$repo/.codex/worktrees/pr-17051-2f47c2b"
git -C "$repo" fetch origin f4df82782b9c198a0a8a4f2d92b0ffd49e0bb28c 2f47c2b918bf522f0ca613c34fbe8e321d6df08d
git -C "$repo" worktree add --detach "$RSPACK_BASE" e903db44117e602124a33cdf3220ceacbc3ed876
git -C "$repo" worktree add --detach "$RSPACK_HEAD" f4df82782b9c198a0a8a4f2d92b0ffd49e0bb28c
git -C "$repo" worktree add --detach "$RSPACK_WIRED" 2f47c2b918bf522f0ca613c34fbe8e321d6df08d
export CARGO_PROFILE_DEV_DEBUG=0 CARGO_INCREMENTAL=0
node verify.mjs
```

## Run the compiler comparison

Set RSPACK_CORE to the absolute packages/rspack directory built from the integrated CI checkout. Install the workspace dependencies there and run `pnpm --dir packages/rspack run prepare` followed by `pnpm --dir packages/rspack exec rs lib --no-dts`. The comparison uses the same JS runtime and switches the native library in separate processes.

```sh
for spec in 'base 47363901791 EMPTY' 'head 47666231009 EMPTY' 'wired 47666281304 page.html'; do
  set -- $spec
  gh run download "$2" -R web-infra-dev/rspack -n bindings-x86_64-unknown-linux-gnu -D ".$1"
  export RSPACK_BINDING="$PWD/.$1/rspack.linux-x64-gnu.node"
  export NAPI_RS_NATIVE_LIBRARY_PATH="$RSPACK_BINDING"
  node compiler.cjs native during "$3"
done
node compiler.cjs native before EMPTY
node compiler.cjs watchpack during observe
```

The CI timing trials used the observe argument to capture the automatic builds for 3.5 seconds. After the control write the fixture checks the bundle against a fresh directory read. The narrower interval in the native compiler trial is scheduler-dependent. The scan-level watch hook provides an ordering-independent reproduction of the timestamp decision.

| CI run | Checkout | Parents for CI merges |
| --- | --- | --- |
| [Merge base](https://github.com/web-infra-dev/rspack/actions/runs/47363901791) | e903db44117e602124a33cdf3220ceacbc3ed876 | push build |
| [PR](https://github.com/web-infra-dev/rspack/actions/runs/47666231009/job/146134883032) | 48b9fbcff2927945d967df2732a23d93da5b5044 | 07910a8f1b5f12847e101d390269b9a0a58075c3 and f4df82782b9c198a0a8a4f2d92b0ffd49e0bb28c |
| [Integration](https://github.com/web-infra-dev/rspack/actions/runs/47666281304/job/146135161691) | 7cbaaf59c92f3957d61a98174a626aa37090521f | 48b9fbcff2927945d967df2732a23d93da5b5044 and 2f47c2b918bf522f0ca613c34fbe8e321d6df08d |
