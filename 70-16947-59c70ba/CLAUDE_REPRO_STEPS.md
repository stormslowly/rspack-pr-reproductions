# A directory removed during watch registration stays present in the next rebuild

The entry optionally imports `./templates/optional`. The resolver records the absent path as missing, and a routes plugin adds the same directory to its context dependencies. A generator briefly creates the directory at the end of the initial build. It disappears while the watcher is filtering 1,200 further optional paths, after checking the directory and before installing the OS watch. The `ignored` predicate accepts everything and only counts how many candidates have been seen. An ordinary edit to the entry then triggers a rebuild.

| After the source edit | Stacked base | PR |
| --- | --- | --- |
| Directory on disk | Absent | Absent |
| Directory timestamp | `null` | Present |
| File timestamp for the same path | `null` | Present |
| Emitted `routes.json` | `{"enabled":false,"fileEntry":"null"}` | `{"enabled":true,"fileEntry":"present"}` |

Both trials per revision gave these results. The emitted asset was still on disk with the same contents after 500 ms idle. A control that keeps the directory absent throughout registration correctly disables the route on the PR.

The [base checks newly added contexts after processing all three dependency lists](https://github.com/web-infra-dev/rspack/blob/2b7925673c1b19fc17f13426b03e098a05b7236d/crates/rspack_watcher/src/paths.rs#L461-L486). The [PR records directory existence while processing the directory list](https://github.com/web-infra-dev/rspack/blob/59c70baeb287ea48ad5b8dc6fa23e1ca085f3ae8/crates/rspack_watcher/src/paths/update.rs#L108-L114). The later scan [skips removal backfill for a path also declared missing](https://github.com/web-infra-dev/rspack/blob/59c70baeb287ea48ad5b8dc6fa23e1ca085f3ae8/crates/rspack_watcher/src/scanner.rs#L169-L176). The directory disappeared before the OS listener could deliver that removal.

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
