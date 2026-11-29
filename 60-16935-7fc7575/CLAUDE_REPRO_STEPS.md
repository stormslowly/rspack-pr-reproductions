# A moved-in tree can hide a newly present loader dependency from an actual rebuild

In the initial tree, `assets/tree/feature` is a regular file and `feature/index.js` is absent. A loader calls `addMissingDependency` for the index and emits fallback content. A separate plugin keeps the parent context and the former file registered. The verifier checks the compilation's dependency sets.

1. Move the original tree away and wait for that rebuild to finish.
2. Move a staged tree containing `feature/index.js` into its place. The staged files and directories have aged mtimes.
3. Read `compiler.modifiedFiles` and the emitted bundle. Edit the loader input independently to verify that it can read the new file.

| Observation | Merge base | PR |
| --- | --- | --- |
| Parent context reported, new index on disk | Yes | Yes |
| Newly present index in `compiler.modifiedFiles` | Yes | No |
| Bundle after the move-triggered rebuild | Generated content | Fallback content |
| Bundle after editing the loader input | Generated content | Generated content |

The move scan records `feature` as a directory with a confirmed mtime. The recovery walk subsequently checks it as a registered file. Its mtime matches, and the walk continues to the next entry before visiting `feature/index.js`. A separate native-binding control on the same head delivered the index when only the registration of the former file was omitted. [Scan-time baseline](https://github.com/web-infra-dev/rspack/blob/7fc75753e24df442ac4268381ced7cd05bc4ba88/crates/rspack_watcher/src/paths/scan.rs#L82-L92) · [Subtree recovery](https://github.com/web-infra-dev/rspack/blob/7fc75753e24df442ac4268381ced7cd05bc4ba88/crates/rspack_watcher/src/trigger.rs#L400-L419)

## Repeat

Run from this case directory. Set `repo` to a configured Rspack checkout with a built `packages/rspack/dist/index.js` matching the control's watcher wrapper. The verifier runs both real bindings in new processes with the same JS core.

```sh
gh run download 45994103736 -R web-infra-dev/rspack -n bindings-x86_64-unknown-linux-gnu -D base
gh run download 46241220031 -R web-infra-dev/rspack -n bindings-x86_64-unknown-linux-gnu -D head
RSPACK_CORE="$repo/packages/rspack/dist/index.js" node verify.mjs base/rspack.linux-x64-gnu.node head/rspack.linux-x64-gnu.node
```

The comparison used x86-64 Linux with glibc and Node.js 22.22.3. The control [CI binding](https://github.com/web-infra-dev/rspack/actions/runs/45994103736/job/140489248131) was built at the PR's merge base, `15ba844c2da0d8ff0ebbcd0e54fe929b06ab3de2`. The reviewed head was `7fc75753e24df442ac4268381ced7cd05bc4ba88`. Its [CI binding](https://github.com/web-infra-dev/rspack/actions/runs/46241220031/job/141278450551) was built at test merge `f08dd1f5046d6313ebc69a3756d847b0da26ff6e`, whose parents are `d5c46486f85eaadaf6c542446814e485a4023f98` and the reviewed head. The watcher and its JS binding sources match the reviewed head. The [first-parent binding](https://github.com/web-infra-dev/rspack/actions/runs/46239476671/job/141272992277) also produced the expected control result.
