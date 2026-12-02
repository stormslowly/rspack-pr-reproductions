# Watchpack control for the directory withdrawal race

At Rspack PR #17010 revision `42632ec458`, withdrawing a nested context can still republish a directory after its removal was processed. The public Rspack watcher still uses the legacy state. The staged API is exercised directly in Rust. The independent Watchpack comparison uses its public `watch` and `collectTimeInfoEntries` methods on Linux x86-64.

## Fixture and invariant

Both fixtures start with `templates` and `templates/package/locales` as explicit contexts. `package` is initially a symlink. With `followSymlinks` disabled the outer scan skips its contents. Replace the symlink with its target at the same path, withdraw only `locales`, and remove the leaf directory. The outer context remains registered. Once the withdrawal and removal finish, the directory table must omit the deleted leaf or report it as missing, including after an empty update.

The predicate accepts all paths. The comparison widens the timing gate from the intermediate directory to either relevant ancestor: the retained outer root or the intermediate package. The staged Rust update reaches the intermediate package after checking the leaf. Watchpack checks the retained outer root synchronously while computing the new set of watches. The Watchpack control does not return a Promise from `ignored`.

## Live results

| Implementation | Result after withdrawal and removal | Empty update |
| --- | --- | --- |
| Watchpack 2.6.4 | absent | absent |
| Merge-base `PathManager`, `d1f223786f` | absent | absent |
| Current public-path state, `42632ec458` | absent | absent |
| Previous and current staged state, deletion during the callback | **present** | **present** |

In the Rust run, the table first stops reporting the directory when the kernel removal is handled. Resuming the suspended ancestor check makes it present again. Deleting before the update is a passing control on the same revision. In Watchpack's original intermediate-only schedule no callback is required for the intermediate component while withdrawing the leaf. An additional run deletes the leaf inside Watchpack’s synchronous predicate for the retained outer root; a helper process acknowledges the actual Linux removal before that predicate returns. Both runs check the directory table immediately after the operations, after a repeat watch call, and after Watchpack delivers an independent checkpoint edit. This compares the externally visible postcondition; JavaScript does not process another Watchpack callback inside a synchronous predicate.

## Re-run

From a clone of the reproduction repository, set up dedicated Rspack worktrees at the exact revisions. Reuse existing matching worktrees if available.

```sh
RSPACK="$HOME/git/rspack"
export RSPACK_BASE="$RSPACK/.codex/worktrees/review-17010-base"
export RSPACK_HEAD="$RSPACK/.codex/worktrees/review-17010-42632ec"
git -C "$RSPACK" fetch origin 42632ec4580f915e471ef98d89d522a87c75e033
git -C "$RSPACK" worktree add --detach "$RSPACK_BASE" d1f223786fcccf34caee742df84a9ed7e417c836
git -C "$RSPACK" worktree add --detach "$RSPACK_HEAD" 42632ec4580f915e471ef98d89d522a87c75e033
cd 121-17010-4049f79/watchpack-42632ec
npm install --prefix .probe-deps --no-save --package-lock=false --ignore-scripts watchpack@2.6.4 graceful-fs@4.2.11
export WATCHPACK_ROOT="$PWD/.probe-deps/node_modules/watchpack"
export CARGO_PROFILE_DEV_DEBUG=0 CARGO_INCREMENTAL=0
node verify.mjs
```

`node watchpack.mjs` runs only the JavaScript comparison. Setting `RSPACK_PREVIOUS` to an additional worktree at `4049f793b1f73987051a048ebc45015ff05abd2e` checks the previous staged revision too. The original run used the npm archives verified against both SHA-512 entries in Rspack’s lockfile. [Watchpack’s watch update](https://github.com/webpack/watchpack/blob/69dfdc034a7e034017188dc18dfeeec640db8ee0/lib/index.js#L323) · [Staged writeback](https://github.com/web-infra-dev/rspack/blob/42632ec4580f915e471ef98d89d522a87c75e033/crates/rspack_watcher/src/watcher_manager.rs#L386)
