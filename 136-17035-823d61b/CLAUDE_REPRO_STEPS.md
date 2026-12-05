# A Windows context containing a dot component misses a nested edit during registration

The only subscription is a context directory. Its regular file `data\d\value.txt` changes from OLD to NEW after the consumer reads it and before the watcher starts. The comparison registers either the ordinary path to `data` or the equivalent absolute path ending in `\.\data`. The verifier checks both spellings with `realpathSync`. All times refer to the same build, and no symlinks or separate file subscriptions are involved.

## Windows results

| Public native watcher | Ordinary path | Dot component |
| --- | --- | --- |
| Merge base e903db4411 | notified | notified |
| #17035 at 823d61bcdb, legacy entry point | notified | notified |
| Previous integrated scanner at 1ad7ca3566 | notified | notified |
| Current integrated scanner at 0bd3ab3612 | notified | missed |

The native snapshot contains the leaf in every trial. Another real edit after registration notifies the context in all eight trials. [Windows native watcher run](https://github.com/stormslowly/rspack/actions/runs/47555374891/job/145784293863)

The [new parent lookup](https://github.com/web-infra-dev/rspack/blob/823d61bcdb99880ce5755da8a64d695d10f3cb00/crates/rspack_watcher/src/watcher_manager.rs#L258-L275) compares the encoded lengths of the stored paths. The explicit root ending in `\.\data` and its enumerated child ending in `\data\d` are the same length. Windows enumerates the [component-normalized path](https://github.com/web-infra-dev/rspack/blob/823d61bcdb99880ce5755da8a64d695d10f3cb00/crates/rspack_watcher/src/watcher_manager.rs#L60-L66). The length check stops before reading the sole directory subscription's start time. The previous and current integrated revisions differ only by the same ancestor lookup change as the PR revisions.

## Compiler result

A loader passes the same absolute context string to `this.addContextDependency`, reads the leaf, and waits while the driver edits it. The registration log confirms that the compiler preserves the dot component. The merge base, PR public entry point, previous integration and Watchpack rebuild automatically to NEW. On current integration, the ordinary path rebuilds to NEW, while the dot spelling still exports OLD after a 3.5-second quiet interval. A control edit to the entry brings it to NEW without touching the leaf again. [Windows compiler.watch run](https://github.com/stormslowly/rspack/actions/runs/47555866006/job/145785826759)

## Repeat using the CI binaries

Run from this case directory in PowerShell on Windows x64 with Node.js and an authenticated GitHub CLI.

```powershell
$matrix = @(
  @{ label = 'base';  run = 47363901791; expected = 'notify' },
  @{ label = 'head';  run = 47554059544; expected = 'notify' },
  @{ label = 'prior'; run = 47533330023; expected = 'notify' },
  @{ label = 'wired'; run = 47554133646; expected = 'miss' }
)
foreach ($item in $matrix) {
  $dir = Join-Path $PWD $item.label
  gh run download $item.run -R web-infra-dev/rspack -n bindings-x86_64-pc-windows-msvc -D $dir
  if ($LASTEXITCODE -ne 0) { throw 'Artifact download failed' }
  $env:RSPACK_BINDING = (Get-ChildItem $dir -Filter '*.node').FullName
  node verify.mjs $item.expected
  if ($LASTEXITCODE -ne 0) { throw "Unexpected result for $($item.label)" }
}
```

To run the compiler fixture, use the packages/rspack JS runtime built from the current integration's CI checkout (install the workspace dependencies, then run `pnpm --dir packages/rspack run prepare` and `pnpm --dir packages/rspack exec rs lib --no-dts`). Set `RSPACK_CORE` to its absolute packages/rspack directory. The integrated revisions have identical packages/rspack sources. The following uses the binaries downloaded above:

```powershell
foreach ($item in $matrix) {
  $env:RSPACK_BINDING = (Get-ChildItem (Join-Path $PWD $item.label) -Filter '*.node').FullName
  $env:NAPI_RS_NATIVE_LIBRARY_PATH = $env:RSPACK_BINDING
  $expected = if ($item.label -eq 'wired') { 'OLD' } else { 'NEW' }
  node compiler.cjs native dot $expected
  if ($LASTEXITCODE -ne 0) { throw "Unexpected bundle for $($item.label)" }
}
node compiler.cjs native plain NEW
node compiler.cjs watchpack dot NEW
```

| Artifact | Checkout | Parents for merge artifacts |
| --- | --- | --- |
| [Base](https://github.com/web-infra-dev/rspack/actions/runs/47363901791) | e903db44117e602124a33cdf3220ceacbc3ed876 | push build |
| [PR head](https://github.com/web-infra-dev/rspack/actions/runs/47554059544) | 2f2ac3bdefa3bfea86bb3f0dd896ce03f8e21b48 | 86099ef23c91bf90861d6f62e2a9a16d17ca89b6 and 823d61bcdb99880ce5755da8a64d695d10f3cb00 |
| [Previous integration](https://github.com/web-infra-dev/rspack/actions/runs/47533330023) | 5ae4482c5880211fa285a3b8e7cdf99692027713 | 7da136fa05aa90d8db4f9dc423c42fa67d4ab0d7 and 1ad7ca356609fb4fbb3c55970acd2f16b24189e2 |
| [Current integration](https://github.com/web-infra-dev/rspack/actions/runs/47554133646/job/145780509671) | 9d4448ea0de25b25d2b09a4ebdd741282140d92d | 2f2ac3bdefa3bfea86bb3f0dd896ce03f8e21b48 and 0bd3ab3612ea28c2d2d2407570cedcb1350738c2 |
