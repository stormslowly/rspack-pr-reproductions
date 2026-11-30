# Withdrawing a nested context after its enclosing package moves leaves obsolete template entries

A loader watches both `templates` and `templates/packages/docs/views`. The child scan records `nested/theme.txt`. Move the intermediate `docs` directory out of the tree, then edit the application entry. The loader now retains only the outer context and registers a separate readiness file. Editing that file triggers an independent rebuild after the child subscription has been withdrawn. A plugin emits a manifest from the compiler's file timestamp map.

| At the original path | Stacked base | PR | Rspack's JS watcher |
| --- | --- | --- | --- |
| Template on disk | Absent | Absent | Absent |
| Old file timestamp in the snapshot | No key | `1600000000125` | No key |
| Old `nested` directory still listed | No | Yes | No |
| Emitted `views.json` on the independent rebuild | `[]` | `["theme.txt"]` | `[]` |

The ordinary-directory case reproduced twice per native revision. The paths have conventional spelling, and all events come from the real filesystem. Making `packages` a workspace directory symlink with `followSymlinks: false` also reproduced the fault. On the PR, moving `views` itself while keeping its ancestor directories in place clears the entries. This differs from [case 62](../62-16935-6f7cd77), where the withdrawn context itself moved.

When an intermediate directory is missing, [the ancestry check](https://github.com/web-infra-dev/rspack/blob/ffd8e69671fe27f44472eb1e83d1473cef240f16/crates/rspack_watcher/src/paths/entries.rs#L22-L43) fails and [context withdrawal](https://github.com/web-infra-dev/rspack/blob/ffd8e69671fe27f44472eb1e83d1473cef240f16/crates/rspack_watcher/src/paths/entries.rs#L152-L183) takes the generic cleanup path. That path [preserves records based on lexical ancestry](https://github.com/web-infra-dev/rspack/blob/ffd8e69671fe27f44472eb1e83d1473cef240f16/crates/rspack_watcher/src/paths/entries.rs#L252-L274). The surviving outer context therefore keeps descendants at the vanished path.

## Run

Run in this directory. The compiler package is identical in both native trials. The JS control uses its bundled Watchpack 2.6.4 with the PR binding.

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
