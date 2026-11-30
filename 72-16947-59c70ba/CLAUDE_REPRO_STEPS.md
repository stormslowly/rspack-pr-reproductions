# Expanding the watch to a parent resets a covered child's safe time

A loader first watches `templates/partials`. It also tracks an optional missing file inside `partials` across every build. A manifest plugin caches the partials listing. When a build requests the manifest, it refreshes the cache if the directory's safe time is at or after the cache read. After the first manifest is emitted, two deferred builds do not request it.

During the first deferred phase, removing the last partial triggers a real watch rebuild. The verifier checks that the child directory's safe time includes the removal. The next source edit replaces the explicit child context with its parent, `templates`, leaving the child's optional file subscription in place. A later build requests the manifest again.

| After expanding to the parent | Stacked base | PR | Rspack's JS watcher (Watchpack 2.6.4) |
| --- | --- | --- | --- |
| Contents of `partials` on disk | Empty | Empty | Empty |
| Child safe time | Preserves the observed removal time | `0` | Preserves the observed removal time |
| Emitted `partials.json` | `[]` | `["item.txt"]` | `[]` |

Both native comparisons repeated in fresh processes. A PR control that adds the parent but retains the explicit child context also keeps the removal time and emits an empty list. The JS control uses the PR binding with `experiments.nativeWatcher: false`. All runs retain the missing file subscription in the child.

[Unwatching the last explicit directory subscription resets `last_watch_event`](https://github.com/web-infra-dev/rspack/blob/59c70baeb287ea48ad5b8dc6fa23e1ca085f3ae8/crates/rspack_watcher/src/watcher_manager.rs#L149-L157). During this change the new parent has been registered but its scan has not attached the child yet. The missing file keeps the child's watcher alive. The reset discards the observed removal time before [the child becomes a member of the parent context](https://github.com/web-infra-dev/rspack/blob/59c70baeb287ea48ad5b8dc6fa23e1ca085f3ae8/crates/rspack_watcher/src/paths/entries.rs#L117-L138).

## Re-run on Linux x86-64

The verifier was run with Node.js 22.22.3 and the Linux x86-64 glibc CI bindings. Each comparison starts a fresh Rspack compiler on a new filesystem fixture. Both native versions load the same JavaScript compiler package. Its `Watching.ts` and `NativeWatchFileSystem.ts` match the reviewed branch.

```sh
gh run download 46372693681 -R web-infra-dev/rspack -n bindings-x86_64-unknown-linux-gnu -D base
gh run download 46372506718 -R web-infra-dev/rspack -n bindings-x86_64-unknown-linux-gnu -D head
npm pack @rspack-canary/core@2.3.5-canary-f4c21b63-20261129172709 --ignore-scripts --registry=https://registry.npmjs.org
tar -xzf rspack-canary-core-2.3.5-canary-f4c21b63-20261129172709.tgz
node verify.mjs
```

| CI binding | Commit built | Merge parents, in order | Extracted binding SHA-256 |
| --- | --- | --- | --- |
| [Stacked base artifact](https://github.com/web-infra-dev/rspack/actions/runs/46372693681/artifacts/15355167622) | `ab3c21f8b34c73f9a59482614631259ae58a9be9` | `44b3bfd386c9f037c6d67b45f769a36aa32aebf7`, `2b7925673c1b19fc17f13426b03e098a05b7236d` | `8804aec4d0c985ec9f18e6ccc65889a0847f842eb89e223e8dd32e33a15e4000` |
| [PR artifact](https://github.com/web-infra-dev/rspack/actions/runs/46372506718/artifacts/15354798863) | `a0ec70bf9d6fa16205a794aecd770c76f1a664e3` | `2b7925673c1b19fc17f13426b03e098a05b7236d`, `59c70baeb287ea48ad5b8dc6fa23e1ca085f3ae8` | `a4b45a8109ad88b2a4e499245118c6788dc22309f3737148cc14b269bac9a7df` |

The base artifact has the same Git tree as the stacked base `2b7925673c` (`74ef4d522c3e0363ffa83cbe65f120ca6d191c14`). The PR artifact has the same tree as the reviewed head `59c70baeb2` (`16ad7777a2f4b881fe4f4ad9caec35069214a435`).
