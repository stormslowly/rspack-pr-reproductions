# Directory symlink created after initial `watch()` is never followed

[Rspack #17832](https://github.com/web-infra-dev/rspack/pull/17832) enables following directory symlinks inside watched contexts, but `DirNode::apply_live_stat` in `crates/rspack_watcher/src/graph/dir_ingest.rs:177` still guards `PresentEntry::Symlink { target: SymlinkTarget::Directory(real_path), .. }` behind `if follow_symlinks && self.directories.contains_key(&norm)`.

When a directory symlink `ctx/linked -> outside` is created after `ctx`'s initial scan, `self.directories.contains_key(&norm)` is `false`, so `apply_live_stat` falls through to `(None, None)`, records `ctx/linked` as a file, and never attaches a nested watcher to `outside`. Edits to `outside/deep.js` produce no watch events and `collectTimeInfoEntries()` never projects `ctx/linked` or `ctx/linked/deep.js`.

## Versions and environment

- Reviewed PR: `web-infra-dev/rspack#17832`
- Base (merge base): `1c850d5af338b963cb3a8fcec53093f207f4920d`
- Head: `f7cc5cc62f6914bf6607fbcc312f09549de54301`
- Host: Linux `5.15.120.bsk.3-amd64` (Debian x86_64)
- Node.js: `v22.16.0`
- Rust: `rustc 1.102.0-nightly (8eb778d04 2026-11-12)` (`rust-toolchain.toml`: `nightly-2026-11-13`)
- Build command (identical for both worktrees): `pnpm run build:binding:dev`

## Rerun

```sh
repo="$HOME/git/rspack"
base="$repo/.antigravity/worktrees/review-17832-base"
head="$repo/.antigravity/worktrees/review-17832-head"
git -C "$repo" worktree add --detach "$base" 1c850d5af338b963cb3a8fcec53093f207f4920d
git -C "$repo" worktree add --detach "$head" f7cc5cc62f6914bf6607fbcc312f09549de54301
(cd "$base" && pnpm install --prefer-offline && pnpm run build:binding:dev)
(cd "$head" && pnpm install --prefer-offline && pnpm run build:binding:dev)
node verify.mjs "$base" "$head"
```

## Expected vs observed

- **Expected:** A directory symlink created inside an already-watched context directory (`beforeWatch=false`) is followed just like one present before `watch()` (`beforeWatch=true`), reporting edits to `outside/deep.js` as `ctx/linked/deep.js` and projecting `ctx/linked` and `ctx/linked/deep.js` in `collectTimeInfoEntries()`.
- **Observed:**

```text
BASE [beforeWatch=true]: linkedDir=false projectedFile=false notified=false
HEAD [beforeWatch=true]: linkedDir=true projectedFile=true notified=true
HEAD [beforeWatch=false]: linkedDir=false projectedFile=false notified=false
VERIFIED: directory symlink created after initial watch() is never followed on HEAD
```

## Rechecked on 528e7e3

Re-verified on Linux `5.15.120.bsk.3-amd64`, Node.js `v22.16.0`, `rustc 1.102.0-nightly (8eb778d04 2026-11-12)` against merge base `1c850d5af338b963cb3a8fcec53093f207f4920d` and PR #17832 head `528e7e3831d8ae2bdc14d8954e5b2d727c07f627`. The failure reproduces identically:

```text
BASE [beforeWatch=true]: linkedDir=false projectedFile=false notified=false
HEAD [beforeWatch=true]: linkedDir=true projectedFile=true notified=true
HEAD [beforeWatch=false]: linkedDir=false projectedFile=false notified=false
VERIFIED: directory symlink created after initial watch() is never followed on HEAD
```

## Rechecked on cdbc305

Re-verified on Linux `5.15.120.bsk.3-amd64`, Node.js `v22.16.0`, `rustc 1.102.0-nightly (8eb778d04 2026-11-12)` against merge base `1c850d5af338b963cb3a8fcec53093f207f4920d` and PR #17832 head `cdbc3057ac757b33540de1c18c67f9427f6672a3`. `dir_ingest.rs:177` is unchanged and the failure still reproduces identically:

```text
BASE [beforeWatch=true]: linkedDir=false projectedFile=false notified=false
HEAD [beforeWatch=true]: linkedDir=true projectedFile=true notified=true
HEAD [beforeWatch=false]: linkedDir=false projectedFile=false notified=false
VERIFIED: directory symlink created after initial watch() is never followed on HEAD
```

## Rechecked on dfda15f

Re-verified on Linux `5.15.120.bsk.3-amd64`, Node.js `v22.16.0`, `rustc 1.102.0-nightly (8eb778d04 2026-11-12)` against PR #17832 head `dfda15f0cf724b422551c2f3126ec9be001f038c`. Fixed:

```text
BASE [beforeWatch=true]: linkedDir=false projectedFile=false notified=false
HEAD [beforeWatch=true]: linkedDir=true projectedFile=true notified=true
HEAD [beforeWatch=false]: linkedDir=true projectedFile=true notified=true
```
