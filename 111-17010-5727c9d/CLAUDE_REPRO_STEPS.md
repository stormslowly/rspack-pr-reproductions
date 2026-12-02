# A context ending in a slash suppresses the timestamp key for a separate resolver candidate

Create a real `locales` directory. Register `locales/` as a context and `locales` as a missing dependency using `FsWatcher::watch`. The latter is a resolver candidate that the startup scan discovers is an existing directory. Wait for its directory observation before reading the file timestamp table. The probe checks both the exact string key and its existence-only value. A second registration uses `locales` for both subscriptions.

| Collector | Matching spellings | Context with trailing slash |
| --- | --- | --- |
| Merge-base public collector | `locales` exists | both keys exist |
| Current public collector | `locales` exists | both keys exist |
| Previous and current staged collectors | `locales` exists | only `locales/` exists |

The context timestamp is present in all runs. The staged collector suppresses the bare key after finding the normalized path in the directory summary. That summary emits only the logical context spelling. A consumer looking up the original missing-dependency key therefore receives no entry for a directory that was already observed. The probe exercises the staged collector on the state of a real native watcher. [Reviewed code](https://github.com/web-infra-dev/rspack/blob/5727c9d74ee35dc885a0ab75ba01f1f0537cbdd4/crates/rspack_watcher/src/subscriptions.rs#L453)

## Run

From a clone of this reproduction repository, set up three dedicated Rspack worktrees. Existing worktrees at the exact revisions can be reused. The verifier runs the real Rust code using the repository toolchain. Verified on Linux x86-64 with Node.js 22.

```sh
RSPACK="$HOME/git/rspack"
export RSPACK_BASE="$RSPACK/.codex/worktrees/review-17010-base"
export RSPACK_PREVIOUS="$RSPACK/.codex/worktrees/review-17010-2884057"
export RSPACK_HEAD="$RSPACK/.codex/worktrees/review-17010-5727c9d"
git -C "$RSPACK" fetch origin 5727c9d74ee35dc885a0ab75ba01f1f0537cbdd4
git -C "$RSPACK" worktree add --detach "$RSPACK_BASE" d1f223786fcccf34caee742df84a9ed7e417c836
git -C "$RSPACK" worktree add --detach "$RSPACK_PREVIOUS" 288405782c1d7c3060b4d56fc3d14a41c4ec983a
git -C "$RSPACK" worktree add --detach "$RSPACK_HEAD" 5727c9d74ee35dc885a0ab75ba01f1f0537cbdd4
export CARGO_PROFILE_DEV_DEBUG=0 CARGO_INCREMENTAL=0
cd 111-17010-5727c9d
node verify.mjs
```
