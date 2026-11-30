# An absent template directory reuses a deleted file's timestamp

A loader watches `templates` and explicitly depends on `templates/pkg/theme`, a file in a linked workspace package. With `followSymlinks: false`, the parent context scan stops at `pkg`. The next build drops the explicit file dependency while continuing to watch `templates`. A change to a newly watched readiness file confirms that the new watch is active. The verifier then deletes the physical workspace file.

A later build declares the logical path as an optional directory. The loader adds the context dependency, and a failed optional import causes the real resolver to register the same path in `missingDependencies`. Another entry edit reads both of the compiler's timestamp tables and emits a template manifest.

| Observation | Stacked base | PR |
| --- | --- | --- |
| File on disk | Absent | Absent |
| Directory entry for the logical path | `null` | `null` |
| File entry for the identical path | `null` | `1600000000000` |
| Template list in the emitted asset | `[]` | `["theme"]` |

The result repeated in two fresh processes per revision. On the PR, skipping just the original explicit file subscription produces `null` and an empty manifest. [Case 69](../69-16947-ff0a43a) covers withdrawing the parent context before re-registration. In this case the parent stays active throughout.

[Retiring a file subscription under a watched ancestor retains its historical file time](https://github.com/web-infra-dev/rspack/blob/59c70baeb287ea48ad5b8dc6fa23e1ca085f3ae8/crates/rspack_watcher/src/paths.rs#L504-L514). Later, [the PR treats that retained time as evidence of presence](https://github.com/web-infra-dev/rspack/blob/59c70baeb287ea48ad5b8dc6fa23e1ca085f3ae8/crates/rspack_watcher/src/watcher_manager.rs#L305-L321) and [suppresses the null file entry for the confirmed absent directory](https://github.com/web-infra-dev/rspack/blob/59c70baeb287ea48ad5b8dc6fa23e1ca085f3ae8/crates/rspack_watcher/src/watcher_manager.rs#L378-L389). The exposed file and directory maps consequently disagree about the deleted path.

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
