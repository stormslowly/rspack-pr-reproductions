# A watched file with a different spelling is reported as removed on case-insensitive APFS

The on-disk file is `assets/theme.css`. A loader reads it and registers the same file as `assets/Theme.css` alongside a context dependency on `assets/`. The file's contents and timestamps remain untouched after the initial build. All inputs are on a case-insensitive volume. The verifier compares the inode numbers before each run, repeats with the exact on-disk spelling as a control, and edits a separate dependency to confirm the watcher still delivers changes.

The directory scan enumerates `theme.css`. Its [missing-file check](https://github.com/web-infra-dev/rspack/blob/a8ab309451ac21ffdfc876118431204fa86d2d92/crates/rspack_watcher/src/scan/directory.rs#L251-L265) compares the registered spelling to the returned paths. It marks `Theme.css` absent even though it resolves. The merge-base scanner checks the requested path with `symlink_metadata`. [Watchpack's initial scan](https://github.com/webpack/watchpack/blob/69dfdc034a7e034017188dc18dfeeec640db8ee0/lib/DirectoryWatcher.js#L978-L990) matches directory entries against its case-folded watcher keys.

| Implementation | Exact spelling | Alternate spelling |
| --- | ---: | ---: |
| Watchpack 2.6.4, idle aggregates naming the file | 0 | 0 |
| Merge base `73d3116be8`, public FsWatcher idle aggregates naming the file | 0 | 0 |
| PR #17035 `a8ab309451`, public FsWatcher idle aggregates naming the file | 0 | 0 |
| PR #17035 `a8ab309451`, new scanner's Remove events for the file | 0 | 1 |
| Downstream #17051 `549a738e8a`, public FsWatcher idle aggregates naming the file | 0 | 1 |

## Run the scan and watch comparisons

Use a case-insensitive macOS volume, Node.js 22, and the pinned Rust toolchain from each Rspack checkout. Set `TMPDIR` to a directory on that volume. From this case directory, run:

```sh
repo="$HOME/git/rspack"
export RSPACK_BASE="$repo/.codex/worktrees/review-17035-dec4-base"
export RSPACK_HEAD="$repo/.codex/worktrees/review-17035-dec4-head"
export RSPACK_WIRED="$repo/.codex/worktrees/review-17051-dec4-wired"
git -C "$repo" fetch origin a8ab309451ac21ffdfc876118431204fa86d2d92 549a738e8a1b46f8364a0a74837e20666e7d075b
git -C "$repo" worktree add --detach "$RSPACK_BASE" 73d3116be8b82cd9b7ab363004f973ec56577757
git -C "$repo" worktree add --detach "$RSPACK_HEAD" a8ab309451ac21ffdfc876118431204fa86d2d92
git -C "$repo" worktree add --detach "$RSPACK_WIRED" 549a738e8a1b46f8364a0a74837e20666e7d075b
npm install --prefix .probe-deps --no-save --package-lock=false --ignore-scripts watchpack@2.6.4
export WATCHPACK_ROOT="$PWD/.probe-deps/node_modules/watchpack"
export CARGO_PROFILE_DEV_DEBUG=0 CARGO_INCREMENTAL=0
node verify.mjs
```

Existing clean worktrees on these commits can be reused. The verifier checks the exact commit and compiles a temporary watcher example in each checkout.

## Run the real compiler comparison

The fixture uses a loader with `addDependency` and `addContextDependency`. With identical JS and native binaries, Watchpack builds once for both spellings. With the new native watcher, requesting `Theme.css` gives a second build before the control edit. The build lists the file under `compiler.modifiedFiles`. The exact-spelling control stays at one build. Every run then emits the updated control value after a real write.

Both backends use `@rspack/core@2.3.6` and the arm64 binding from [CI job 144432450726](https://github.com/web-infra-dev/rspack/actions/runs/47156555188/job/144432450726). CI checked out `42666b49f8e8591a6f9a37593c2e5e5c4b889638`, with parents `244d9c9fa75ea47e157f02222848b87061e6c7b8` and `549a738e8a1b46f8364a0a74837e20666e7d075b`. Its production watcher source matches that downstream head. PR #17035 still uses the legacy scanner for its public entry point.

```sh
gh run download 47156555188 -R web-infra-dev/rspack -n bindings-aarch64-apple-darwin -D .probe-binding
npm install --prefix .compiler --no-save --package-lock=false --ignore-scripts @rspack/core@2.3.6
export RSPACK_CORE="$PWD/.compiler/node_modules/@rspack/core"
export RSPACK_BINDING="$PWD/.probe-binding/rspack.darwin-arm64.node"
export NAPI_RS_NATIVE_LIBRARY_PATH="$RSPACK_BINDING"
node compiler.cjs watchpack 0
node compiler.cjs native 1
```
