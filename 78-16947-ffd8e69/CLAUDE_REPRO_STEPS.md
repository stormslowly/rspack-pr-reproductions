# Dropping an explicit file subscription clears the timestamp needed by a retained missing dependency

The staged implementation on Rspack PR #17010 regresses this same subscription contract at `288405782c`. [Linux comparison and rerun command for PR #17010](pr-17010/CLAUDE_REPRO_STEPS.md)

Two loaders consume the same path inside a linked workspace package with `followSymlinks: false`. A catalog loader looks for an optional directory named `theme` and registers the path as missing when no directory exists there. The workspace actually supplies a regular file at that path. A second loader reads it and registers an explicit file dependency. The parent templates context stays watched.

An entry edit switches off the second loader's use of the file, leaving the catalog's missing dependency registered. A change to the replacement readiness input triggers a further rebuild. The asset plugin uses the file timestamp table to distinguish a known absence from an available theme. The verifier checks the actual dependency categories, the on-disk file, the snapshot and the emitted asset.

| After dropping the file subscription | Stacked base | PR | Rspack's JS watcher |
| --- | --- | --- | --- |
| Theme file on disk | `workspace theme` | `workspace theme` | `workspace theme` |
| File timestamp | `1600000000125` | `null` | `1600000000125` |
| Emitted theme asset after the independent edit | `workspace theme` | `fallback` | `workspace theme` |

The discrepancy repeated in two native trials per revision. With an ordinary package directory in place of the link, the PR preserves the timestamp and emits the real theme. [Case 71](../71-16947-59c70ba) concerns a deleted file. Here the regular file stays present and its missing subscription remains active through every build.

[The withdrawal code knows the missing subscription survives](https://github.com/web-infra-dev/rspack/blob/ffd8e69671fe27f44472eb1e83d1473cef240f16/crates/rspack_watcher/src/paths.rs#L491-L497). [Pruning nonetheless clears the time when the ancestor context cannot reach through the symlink](https://github.com/web-infra-dev/rspack/blob/ffd8e69671fe27f44472eb1e83d1473cef240f16/crates/rspack_watcher/src/paths.rs#L522-L533). The retained missing entry then exports `null`. The scanner only backfills newly added missing paths.

## Run

Run in this directory. The native trials use the same JavaScript compiler. The JS control runs the same fixture with its bundled Watchpack 2.6.4.

```sh
gh run download 46391423153 -R web-infra-dev/rspack -n bindings-x86_64-unknown-linux-gnu -D base
gh run download 46393164296 -R web-infra-dev/rspack -n bindings-x86_64-unknown-linux-gnu -D head
npm pack @rspack-canary/core@2.3.5-canary-f4c21b63-20261129172709 --ignore-scripts --registry=https://registry.npmjs.org
tar -xzf rspack-canary-core-2.3.5-canary-f4c21b63-20261129172709.tgz
node verify.mjs
```

The experiments use Linux x86-64, Node.js 22.22.3 and the Linux glibc CI artifacts. The reviewed base and head are `2a97a1086a5bd8e9cabe2ff2fcd35d43bbb1ea67` and `ffd8e69671fe27f44472eb1e83d1473cef240f16`. The [difference between the two CI builds](https://github.com/web-infra-dev/rspack/compare/c275bee7f6048bb85f249867f6dc19c7bdf6cd60...492c3f1d94cdefe4fc162d14b01e5903fa212f3c) contains the eight watcher source files from this PR. Both test merges include the same additional upstream CSS and stats changes.

| Binding | Commit checked out by CI | Parents, in order | Extracted binding SHA-256 |
| --- | --- | --- | --- |
| [Base](https://github.com/web-infra-dev/rspack/actions/runs/46391423153/artifacts/15365305549) | `c275bee7f6048bb85f249867f6dc19c7bdf6cd60` | `b6b5d553209331cc679a917806387e826a6b7e39`, `2a97a1086a5bd8e9cabe2ff2fcd35d43bbb1ea67` | `e43719d44dddc333b9b8ac34cd1dcf2609822f2f10211a6511cee2ceba221e43` |
| [PR](https://github.com/web-infra-dev/rspack/actions/runs/46393164296/artifacts/15365632586) | `492c3f1d94cdefe4fc162d14b01e5903fa212f3c` | `c275bee7f6048bb85f249867f6dc19c7bdf6cd60`, `ffd8e69671fe27f44472eb1e83d1473cef240f16` | `d81c77694c5d5b9216750c2fb0818efcc3fc9898e9be1e5f412884974e423dbe` |
