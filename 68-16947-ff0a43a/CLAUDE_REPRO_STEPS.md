# A stale directory subscription marks an edited regular file as missing

A theme loader subscribes to both `templates` and its `theme` subdirectory while both are directories. A generator replaces the empty subdirectory with a compiled CSS file at the end of the initial build, before watch registration. After the parent scan completes, edit just the CSS file. An assets plugin consults `compiler.fileTimestamps` for the rebuild. It uses fallback CSS when the watcher reports a known absence (`null`) and otherwise reads the template on disk.

| Result of editing the template | Merge base, native | PR, native | Rspack's JS watcher |
| --- | --- | --- | --- |
| Old child context still registered immediately before edit | Yes | Yes | No |
| Edit reported and rebuild ran | Yes | Yes | Yes |
| File entry in the rebuild's timestamp table | Present | `null` | Present |
| Contents on disk | `compiled-v2` | `compiled-v2` | `compiled-v2` |
| Contents of emitted `theme.css`, including after 500 ms idle | `compiled-v2` | `fallback` | `compiled-v2` |

A regular file at the former directory path [fails the directory metadata check](https://github.com/web-infra-dev/rspack/blob/ff0a43abefcfd1cdf163ba8bbd892618ffb24653/crates/rspack_watcher/src/directory_watcher.rs#L327-L340). The manager then [appends a null file entry](https://github.com/web-infra-dev/rspack/blob/ff0a43abefcfd1cdf163ba8bbd892618ffb24653/crates/rspack_watcher/src/watcher_manager.rs#L575-L589) after the parent has exported the actual file. The final null wins during conversion into the JS map. This occurs during the rebuild with the child subscription still active. [Case 65](../65-16947-77547f9) covers the later snapshot after withdrawal, which the PR has fixed.

## Re-run

In this case directory on Linux x86-64 with Node.js 22.22.3, run the following commands. The verifier starts a fresh compiler process for each observation and checks two native trials per revision. The JS control uses the same compiler package, the PR binding and the bundled Watchpack 2.6.4. On this input the JS watcher had already withdrawn the former directory subscription before the edit.

```sh
gh run download 46278241696 -R web-infra-dev/rspack -n bindings-x86_64-unknown-linux-gnu -D base
gh run download 46345339116 -R web-infra-dev/rspack -n bindings-x86_64-unknown-linux-gnu -D head
npm pack @rspack-canary/core@2.3.5-canary-f4c21b63-20261129172709 --ignore-scripts --registry=https://registry.npmjs.org
tar -xzf rspack-canary-core-2.3.5-canary-f4c21b63-20261129172709.tgz
node verify.mjs
```

The control is the [Linux x86-64 glibc binding from the merge base](https://github.com/web-infra-dev/rspack/actions/runs/46278241696/artifacts/15316989048), `f4c21b630a745c5855431c7b87fd10739e48d7e5`. Its parent is `d5c46486f85eaadaf6c542446814e485a4023f98`. The [PR binding](https://github.com/web-infra-dev/rspack/actions/runs/46345339116/artifacts/15344246031) comes from test merge `48729af502127cfdc258cd8bdf7af7522190aeec`. Its parents in order are the control and [the reviewed head](https://github.com/web-infra-dev/rspack/commit/ff0a43abefcfd1cdf163ba8bbd892618ffb24653), `ff0a43abefcfd1cdf163ba8bbd892618ffb24653`. The test merge and head have the same Git tree, `3a7c52bb4809dcc433de22668b91e11ef0b46a1f`.

The SHA-256 hashes of the extracted bindings are `9d508c4ea9b87cdc99ad6c2b5e87e1adcc9814c20ef53b6227e9e93070ccbe4f` (control) and `7a3350269d79f9aab7bcbc5a2f1aa4d9c53f0baf130bf8e7f946c5808123386f` (PR).
