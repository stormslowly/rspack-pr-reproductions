# console.dir hides package metadata from a createModule plugin

The fixture has one entry and a package containing `name` and `version`. Its `createModule` tap calls Node's `Console.dir` with default options. The verifier captures the output before and after `Reflect.ownKeys(data)`. Both calls should print the package values.

| Operation in the tap | Merge base | PR head |
| --- | --- | --- |
| `console.dir(data)` on a fresh snapshot | `{ name: 'metadata-fixture', version: '1.0.0' }` | `{}` |
| `Reflect.ownKeys(data)` | `['name', 'version']` | `['name', 'version']` |
| `console.dir(data)` after listing keys | Both package values | Both fields show `Symbol(unread description field)` |
| `console.dir({ ...data })` | Both package values | Both package values |

Node's `console.dir` disables custom inspectors by default. This leaves the backing target empty on the first call and exposes its placeholder values on the second. [Node's console.dir implementation](https://github.com/nodejs/node/blob/v24.19.0/lib/internal/console/constructor.js#L447-L455) · [Rspack's custom inspector](https://github.com/web-infra-dev/rspack/blob/bddafe511366a78c0ab4baa6a44234de9b90a3a9/packages/rspack/src/util/createDescriptionFileData.ts#L26-L32)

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
