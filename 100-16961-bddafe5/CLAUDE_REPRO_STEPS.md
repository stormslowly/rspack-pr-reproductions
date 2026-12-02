# Cloning module resolution data fails in a createModule plugin

The fixture has one entry and a package with a name and version. Its `createModule` tap passes the entire `resourceResolveData` record to `structuredClone` and to a Node `MessagePort`. The expected result in both cases is a separate record containing the original package name. A plugin should also be able to let the clone call run normally and finish the build.

| Operation in the tap | Merge base | PR head |
| --- | --- | --- |
| `structuredClone(resourceResolveData)` | Copied `metadata-fixture` | Threw `DataCloneError` |
| `port.postMessage(resourceResolveData)` | Received `metadata-fixture` | Threw `DataCloneError` |
| Send the record with a plain copy of its nested metadata | Received `metadata-fixture` | Received `metadata-fixture` |
| Let the clone call run without a catch | Build passed | Build failed |

The new nested Proxy also prevents the outer record from being cloned. The verifier records the two exceptions, checks the documented workaround, and lets a final clone call propagate out of the hook. [Proxy construction](https://github.com/web-infra-dev/rspack/blob/bddafe511366a78c0ab4baa6a44234de9b90a3a9/packages/rspack/src/util/createDescriptionFileData.ts#L32) · [Documented workaround](https://github.com/web-infra-dev/rspack/blob/bddafe511366a78c0ab4baa6a44234de9b90a3a9/website/docs/en/api/plugin-api/normal-module-factory-hooks.mdx#L194)

## Revisions and environment

The merge base was [f8f787a](https://github.com/web-infra-dev/rspack/commit/f8f787a49999265deeb478567843c5f7e0f2aee3). The reviewed head was [bddafe5](https://github.com/web-infra-dev/rspack/commit/bddafe511366a78c0ab4baa6a44234de9b90a3a9). Both were built directly in separate worktrees with the repository's development profile, Rust nightly 2026-11-13 and pnpm 12.23.0. Both Node.js 22.22.3 and 24.19.0 produced the results above on Linux x86-64 with glibc 2.36.

## Rerun

Set `RSPACK` to an Rspack Git checkout. Run the following from this case directory on Linux x86-64. The verifier starts a fresh Node process for each revision and checks that its matching native binding was loaded.

```sh
BASE="$RSPACK/.codex/worktrees/review-16961-base-f8f787a"
HEAD_TREE="$RSPACK/.codex/worktrees/review-16961-head-bddafe5"
git -C "$RSPACK" fetch origin refs/pull/16961/head
git -C "$RSPACK" worktree add --detach "$BASE" f8f787a49999265deeb478567843c5f7e0f2aee3
git -C "$RSPACK" worktree add --detach "$HEAD_TREE" bddafe511366a78c0ab4baa6a44234de9b90a3a9
for tree in "$BASE" "$HEAD_TREE"; do
  (
    set -e
    cd "$tree"
    export CARGO_TARGET_DIR="$PWD/target" CARGO_INCREMENTAL=0 CARGO_BUILD_JOBS=16
    pnpm install --frozen-lockfile --ignore-scripts --filter @rspack/core... --filter @rspack/binding --filter rspack-root
    pnpm run build:binding:dev
    pnpm --filter @rspack/core run prepare
    pnpm --filter @rspack/core run build
  ) || exit 1
done
node verify.mjs "$BASE" "$HEAD_TREE"
```

With both revisions already built, only the final command is needed.
