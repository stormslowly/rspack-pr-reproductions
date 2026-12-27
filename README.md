# Rspack PR reproductions

Small, independently runnable reproductions of issues found while reviewing Rspack
pull requests. Case directories use `NN-PR_ID-SHORT_COMMIT_ID`.

| Case | Pull request | Reviewed commit | Problem |
| --- | --- | --- | --- |
| [01-16770-6580852](01-16770-6580852/CLAUDE_REPRO_STEPS.md) | [#16770](https://github.com/web-infra-dev/rspack/pull/16770) | `6580852` | An ignored TypeScript path overrides an explicit browser alias. |
| [02-16770-6580852](02-16770-6580852/CLAUDE_REPRO_STEPS.md) | [#16770](https://github.com/web-infra-dev/rspack/pull/16770) | `6580852` | An ignored relative file overrides the importer's browser mapping. |
| [03-16803-79f0b66](03-16803-79f0b66/CLAUDE_REPRO_STEPS.md) | [#16803](https://github.com/web-infra-dev/rspack/pull/16803) | `79f0b66` | Replacing or downgrading a recursive parent drops the child watch on Linux. |
| [04-16803-79f0b66](04-16803-79f0b66/CLAUDE_REPRO_STEPS.md) | [#16803](https://github.com/web-infra-dev/rspack/pull/16803) | `79f0b66` | A failed recursive upgrade loses a working file subscription. |
| [05-16803-79f0b66](05-16803-79f0b66/CLAUDE_REPRO_STEPS.md) | [#16803](https://github.com/web-infra-dev/rspack/pull/16803) | `79f0b66` | Replacing a watch at the inotify quota fails on every retry. |
| [06-16803-79f0b66](06-16803-79f0b66/CLAUDE_REPRO_STEPS.md) | [#16803](https://github.com/web-infra-dev/rspack/pull/16803) | `79f0b66` | Native re-registration time grows quadratically with the directory count. |
| [07-16803-8103c48](07-16803-8103c48/CLAUDE_REPRO_STEPS.md) | [#16803](https://github.com/web-infra-dev/rspack/pull/16803) | `8103c48` | Downgrading a child silently breaks its retained recursive ancestor. |
| [08-16803-8103c48](08-16803-8103c48/CLAUDE_REPRO_STEPS.md) | [#16803](https://github.com/web-infra-dev/rspack/pull/16803) | `8103c48` | A downgrade drops concurrent writes and loses a working watch on reattachment failure. |
| [09-16803-8103c48](09-16803-8103c48/CLAUDE_REPRO_STEPS.md) | [#16803](https://github.com/web-infra-dev/rspack/pull/16803) | `8103c48` | Bulk mode downgrades of disjoint directories take quadratic time on Linux. |
| [10-16804-50e590b](10-16804-50e590b/CLAUDE_REPRO_STEPS.md) | [#16804](https://github.com/web-infra-dev/rspack/pull/16804) | `50e590b` | The macOS context watch narrows to its only child and misses new siblings. |
| [11-16804-50e590b](11-16804-50e590b/CLAUDE_REPRO_STEPS.md) | [#16804](https://github.com/web-infra-dev/rspack/pull/16804) | `50e590b` | Creating an entry inside a missing dependency that became a directory produces no event. [Verified again on PR 17344.](11-16804-50e590b/CLAUDE_REPRO_STEPS.md#verified-on-pr-17344) |
| [12-16804-50e590b](12-16804-50e590b/CLAUDE_REPRO_STEPS.md) | [#16804](https://github.com/web-infra-dev/rspack/pull/16804) | `50e590b` | Moving a file with an aged mtime into nested contexts invalidates only one subscriber. |
| [13-16804-50e590b](13-16804-50e590b/CLAUDE_REPRO_STEPS.md) | [#16804](https://github.com/web-infra-dev/rspack/pull/16804) | `50e590b` | The outer context consumes the inner context's recovery before event delivery. |
| [14-16804-50e590b](14-16804-50e590b/CLAUDE_REPRO_STEPS.md) | [#16804](https://github.com/web-infra-dev/rspack/pull/16804) | `50e590b` | A watch update during the JavaScript ignored predicate delivers a revoked file. |
| [15-16804-50e590b](15-16804-50e590b/CLAUDE_REPRO_STEPS.md) | [#16804](https://github.com/web-infra-dev/rspack/pull/16804) | `50e590b` | Removing a directory subtree repeatedly compacts the same owner's subscription list. |
| [16-16803-1eb9e4f](16-16803-1eb9e4f/CLAUDE_REPRO_STEPS.md) | [#16803](https://github.com/web-infra-dev/rspack/pull/16803) | `1eb9e4f` | Replacing a watched directory under the same name loses future edits. |
| [17-16803-1eb9e4f](17-16803-1eb9e4f/CLAUDE_REPRO_STEPS.md) | [#16803](https://github.com/web-infra-dev/rspack/pull/16803) | `1eb9e4f` | Retrying a partially covered recursive root releases working watches after a permission or quota error. |
| [18-16803-1eb9e4f](18-16803-1eb9e4f/CLAUDE_REPRO_STEPS.md) | [#16803](https://github.com/web-infra-dev/rspack/pull/16803) | `1eb9e4f` | Existing directory symlinks are skipped when following symlinks is enabled. |
| [19-16803-1eb9e4f](19-16803-1eb9e4f/CLAUDE_REPRO_STEPS.md) | [#16803](https://github.com/web-infra-dev/rspack/pull/16803) | `1eb9e4f` | Installing and withdrawing a large recursive watch takes longer on Linux. |
| [20-16803-1eb9e4f](20-16803-1eb9e4f/CLAUDE_REPRO_STEPS.md) | [#16803](https://github.com/web-infra-dev/rspack/pull/16803) | `1eb9e4f` | An unclosed native watcher retains its inotify instance after garbage collection. |
| [21-16812-addcfcc](21-16812-addcfcc/CLAUDE_REPRO_STEPS.md) | [#16812](https://github.com/web-infra-dev/rspack/pull/16812) | `addcfcc` | Removing a file alias also releases the independent watch on its real path when the alias was registered first. |
| [22-16812-addcfcc](22-16812-addcfcc/CLAUDE_REPRO_STEPS.md) | [#16812](https://github.com/web-infra-dev/rspack/pull/16812) | `addcfcc` | Registering one file below the macOS /tmp symlink subscribes to unrelated events across the volume. |
| [23-16812-addcfcc](23-16812-addcfcc/CLAUDE_REPRO_STEPS.md) | [#16812](https://github.com/web-infra-dev/rspack/pull/16812) | `addcfcc` | Empty native watch updates on macOS repeatedly walk the ancestors of every retained dependency. |
| [24-16837-a636fd5](24-16837-a636fd5/CLAUDE_REPRO_STEPS.md) | [#16837](https://github.com/web-infra-dev/rspack/pull/16837) | `a636fd5` | A real file creation on Linux can reset its directory's safe time to zero when a missing dependency uses an extra separator. |
| [25-16837-a636fd5](25-16837-a636fd5/CLAUDE_REPRO_STEPS.md) | [#16837](https://github.com/web-infra-dev/rspack/pull/16837) | `a636fd5` | A rebuild can omit existing directories from `compiler.contextTimestamps` while their nested watches are being registered. |
| [26-16844-75cd589](26-16844-75cd589/CLAUDE_REPRO_STEPS.md) | [#16844](https://github.com/web-infra-dev/rspack/pull/16844) | `75cd589` | Unsubscribing a nested context during a subtree scan drops the subtree's entries from a retained outer context. |
| [27-16844-6f4771a](27-16844-6f4771a/CLAUDE_REPRO_STEPS.md) | [#16844](https://github.com/web-infra-dev/rspack/pull/16844) | `6f4771a` | A metadata event on a directory symlink hides its target's children from the watch snapshot. |
| [28-16844-6f4771a](28-16844-6f4771a/CLAUDE_REPRO_STEPS.md) | [#16844](https://github.com/web-infra-dev/rspack/pull/16844) | `6f4771a` | Scanning retired siblings delays native notifications for a file that remains watched. |
| [29-16844-000ba94](29-16844-000ba94/CLAUDE_REPRO_STEPS.md) | [#16844](https://github.com/web-infra-dev/rspack/pull/16844) | `000ba94` | A nested scan reading a second mtime drops the retained outer context's pending file change. |
| [30-16844-f5cd1d2](30-16844-f5cd1d2/CLAUDE_REPRO_STEPS.md) | [#16844](https://github.com/web-infra-dev/rspack/pull/16844) | `f5cd1d2` | Restoring a missing directory with a preserved mtime leaves stale loader output in the rebuilt bundle. |
| [31-16844-ce42116](31-16844-ce42116/CLAUDE_REPRO_STEPS.md) | [#16844](https://github.com/web-infra-dev/rspack/pull/16844) | `ce42116` | The new watcher test fails to compile under workspace Clippy when comparing an optional borrowed path. |
| [32-16844-b7c725c](32-16844-b7c725c/CLAUDE_REPRO_STEPS.md) | [#16844](https://github.com/web-infra-dev/rspack/pull/16844) | `b7c725c` | The compiler reports an existing directory as missing after its covering context unsubscribes. |
| [33-16844-b7c725c](33-16844-b7c725c/CLAUDE_REPRO_STEPS.md) | [#16844](https://github.com/web-infra-dev/rspack/pull/16844) | `b7c725c` | The restored-directory compiler test fails in an isolated process and passes after another watcher learns millisecond precision. |
| [34-16844-041d879](34-16844-041d879/CLAUDE_REPRO_STEPS.md) | [#16844](https://github.com/web-infra-dev/rspack/pull/16844) | `041d879` | A queued directory removal leaves an explicitly watched child with its old timestamp after the covering context retires. |
| [35-16844-34426f2](35-16844-34426f2/CLAUDE_REPRO_STEPS.md) | [#16844](https://github.com/web-infra-dev/rspack/pull/16844) | `34426f2` | A moved subtree can leave timestamps for a watched file, a rescanned file, or a retained nested context in the compiler snapshot. |
| [36-16899-31d03a0](36-16899-31d03a0/CLAUDE_REPRO_STEPS.md) | [#16899](https://github.com/web-infra-dev/rspack/pull/16899) | `31d03a0` | Resuming a native watch repeats the JavaScript ignore check for files already filtered during a rebuild. |
| [37-16899-31d03a0](37-16899-31d03a0/CLAUDE_REPRO_STEPS.md) | [#16899](https://github.com/web-infra-dev/rspack/pull/16899) | `31d03a0` | A long initial directory scan can start another compilation after the updated bundle was already emitted. |
| [38-16899-31d03a0](38-16899-31d03a0/CLAUDE_REPRO_STEPS.md) | [#16899](https://github.com/web-infra-dev/rspack/pull/16899) | `31d03a0` | A failed native watch registration silences the callback for an independently watched file. |
| [39-16898-4581466](39-16898-4581466/CLAUDE_REPRO_STEPS.md) | [#16898](https://github.com/web-infra-dev/rspack/pull/16898) | `4581466` | Native-watch timestamp snapshots take longer before an incremental rebuild with thousands of resolver misses. |
| [40-16906-de0d017](40-16906-de0d017/CLAUDE_REPRO_STEPS.md) | [#16906](https://github.com/web-infra-dev/rspack/pull/16906) | `de0d017` | Stats JSON loses a field added by a plugin that wraps the compilation's factory method. |
| [41-16891-d0b6cf9](41-16891-d0b6cf9/CLAUDE_REPRO_STEPS.md) | [#16891](https://github.com/web-infra-dev/rspack/pull/16891) | `d0b6cf9` | Loader fallbacks that check the resolver error code stop working when a preferred file is missing. |
| [42-16917-bfdfaf1](42-16917-bfdfaf1/CLAUDE_REPRO_STEPS.md) | [#16917](https://github.com/web-infra-dev/rspack/pull/16917) | `bfdfaf1` | A change before watch registration can start a rebuild with timestamps missing for existing context files. |
| [43-16917-bfdfaf1](43-16917-bfdfaf1/CLAUDE_REPRO_STEPS.md) | [#16917](https://github.com/web-infra-dev/rspack/pull/16917) | `bfdfaf1` | An initial scan of a large flat directory takes longer to report a file changed before registration. |
| [44-16917-bfdfaf1](44-16917-bfdfaf1/CLAUDE_REPRO_STEPS.md) | [#16917](https://github.com/web-infra-dev/rspack/pull/16917) | `bfdfaf1` | Scanning a moved-in tree bypasses the blocking worker limit used when the same tree is first registered. |
| [45-16920-22ddb87](45-16920-22ddb87/CLAUDE_REPRO_STEPS.md) | [#16920](https://github.com/web-infra-dev/rspack/pull/16920) | `22ddb87` | Withdrawing a missing dependency during a subtree scan leaves its existing file out of the compiler timestamp map. |
| [46-16920-22ddb87](46-16920-22ddb87/CLAUDE_REPRO_STEPS.md) | [#16920](https://github.com/web-infra-dev/rspack/pull/16920) | `22ddb87` | Directory commits can force a synchronous timestamp query to collect the entire watch registry repeatedly. |
| [47-16920-22ddb87](47-16920-22ddb87/CLAUDE_REPRO_STEPS.md) | [#16920](https://github.com/web-infra-dev/rspack/pull/16920) | `22ddb87` | Closing a live directory scan runs the JavaScript ignore predicate a second time for every file. |
| [48-16935-d5a236e](48-16935-d5a236e/CLAUDE_REPRO_STEPS.md) | [#16935](https://github.com/web-infra-dev/rspack/pull/16935) | `d5a236e` | The WASI binding target fails to compile in the watcher path normalizer. |
| [49-16935-d5a236e](49-16935-d5a236e/CLAUDE_REPRO_STEPS.md) | [#16935](https://github.com/web-infra-dev/rspack/pull/16935) | `d5a236e` | A POSIX context file ending in a literal backslash gets a timestamp under a nonexistent filename. |
| [50-16935-d5a236e](50-16935-d5a236e/CLAUDE_REPRO_STEPS.md) | [#16935](https://github.com/web-infra-dev/rspack/pull/16935) | `d5a236e` | A missing dependency created as a directory is reported changed but still listed as missing. |
| [51-16935-d5a236e](51-16935-d5a236e/CLAUDE_REPRO_STEPS.md) | [#16935](https://github.com/web-infra-dev/rspack/pull/16935) | `d5a236e` | Removing an empty nested context registered with a trailing slash adds the deleted child to changedFiles. |
| [52-16935-fc99651](52-16935-fc99651/CLAUDE_REPRO_STEPS.md) | [#16935](https://github.com/web-infra-dev/rspack/pull/16935) | `fc99651` | Withdrawing a parent context makes a retained, present directory read as a missing dependency. |
| [53-16935-fc99651](53-16935-fc99651/CLAUDE_REPRO_STEPS.md) | [#16935](https://github.com/web-infra-dev/rspack/pull/16935) | `fc99651` | Reapplying a directory's existing permissions produces a redundant change after it appears as a missing dependency. |
| [54-16935-fc99651](54-16935-fc99651/CLAUDE_REPRO_STEPS.md) | [#16935](https://github.com/web-infra-dev/rspack/pull/16935) | `fc99651` | Capturing a timestamp snapshot reads each registered record twice and takes longer on a large watch graph. |
| [55-16935-82c616b](55-16935-82c616b/CLAUDE_REPRO_STEPS.md) | [#16935](https://github.com/web-infra-dev/rspack/pull/16935) | `82c616b` | Edits to a context-only template stop rebuilding an asset after the path switches from file to directory and back. |
| [56-16935-82c616b](56-16935-82c616b/CLAUDE_REPRO_STEPS.md) | [#16935](https://github.com/web-infra-dev/rspack/pull/16935) | `82c616b` | Withdrawing a directory symlink's context before its parent discards the timestamp of its surviving file subscription. |
| [57-16935-c87af0c](57-16935-c87af0c/CLAUDE_REPRO_STEPS.md) | [#16935](https://github.com/web-infra-dev/rspack/pull/16935) | `c87af0c` | Scanning a newly arrived missing directory can consume its only live notification and leave a fallback asset on disk. |
| [58-16935-c87af0c](58-16935-c87af0c/CLAUDE_REPRO_STEPS.md) | [#16935](https://github.com/web-infra-dev/rspack/pull/16935) | `c87af0c` | Retargeting a directory symlink during context withdrawal updates its timestamp without notifying its surviving parent. |
| [59-16935-c87af0c](59-16935-c87af0c/CLAUDE_REPRO_STEPS.md) | [#16935](https://github.com/web-infra-dev/rspack/pull/16935) | `c87af0c` | With symlink following enabled, withdrawing a link to a sibling directory before its parent erases a retained file timestamp. |
| [60-16935-7fc7575](60-16935-7fc7575/CLAUDE_REPRO_STEPS.md) | [#16935](https://github.com/web-infra-dev/rspack/pull/16935) | `7fc7575` | Moving a tree over a formerly watched file can omit its new index from modifiedFiles and leave fallback content in the rebuilt bundle. |
| [61-16935-7fc7575](61-16935-7fc7575/CLAUDE_REPRO_STEPS.md) | [#16935](https://github.com/web-infra-dev/rspack/pull/16935) | `7fc7575` | Replacing a directory symlink with a real directory during context withdrawal suppresses the surviving parent's change notification. |
| [62-16935-6f7cd77](62-16935-6f7cd77/CLAUDE_REPRO_STEPS.md) | [#16935](https://github.com/web-infra-dev/rspack/pull/16935) | `6f7cd77` | Withdrawing a moved-away nested context leaves its deleted files and directories in the surviving parent's watch snapshot. |
| [63-16935-ae6142f](63-16935-ae6142f/CLAUDE_REPRO_STEPS.md) | [#16935](https://github.com/web-infra-dev/rspack/pull/16935) | `ae6142f` | Withdrawing a batch of absent directory dependencies repeatedly scans all retained contexts and delays the next watch notification. |
| [64-16935-52e5461](64-16935-52e5461/CLAUDE_REPRO_STEPS.md) | [#16935](https://github.com/web-infra-dev/rspack/pull/16935) | `52e5461` | Moving a package can leave deleted templates in the emitted manifest when a nested context contains an extra separator. |
| [65-16947-77547f9](65-16947-77547f9/CLAUDE_REPRO_STEPS.md) | [#16947](https://github.com/web-infra-dev/rspack/pull/16947) | `77547f9` | Withdrawing a former directory subscription erases a template from a still-watched parent's manifest. |
| [66-16947-77547f9](66-16947-77547f9/CLAUDE_REPRO_STEPS.md) | [#16947](https://github.com/web-infra-dev/rspack/pull/16947) | `77547f9` | Directory metadata events walk every resolver candidate and delay delivery of an unrelated source edit. |
| [67-16947-77547f9](67-16947-77547f9/CLAUDE_REPRO_STEPS.md) | [#16947](https://github.com/web-infra-dev/rspack/pull/16947) | `77547f9` | A rebuild during dependency registration reports an edited file as changed but omits its timestamp. |
| [68-16947-ff0a43a](68-16947-ff0a43a/CLAUDE_REPRO_STEPS.md) | [#16947](https://github.com/web-infra-dev/rspack/pull/16947) | `ff0a43a` | An edited regular file reads as missing and emits fallback CSS while its old directory subscription is still active. |
| [69-16947-ff0a43a](69-16947-ff0a43a/CLAUDE_REPRO_STEPS.md) | [#16947](https://github.com/web-infra-dev/rspack/pull/16947) | `ff0a43a` | A deleted file re-registered as missing reuses a stale timestamp after its explicit watch and its parent context retire. |
| [70-16947-59c70ba](70-16947-59c70ba/CLAUDE_REPRO_STEPS.md) | [#16947](https://github.com/web-infra-dev/rspack/pull/16947) | `59c70ba` | Deleting an optional directory during registration leaves its route enabled in the next rebuild. |
| [71-16947-59c70ba](71-16947-59c70ba/CLAUDE_REPRO_STEPS.md) | [#16947](https://github.com/web-infra-dev/rspack/pull/16947) | `59c70ba` | An absent optional directory reuses a deleted workspace file’s timestamp in the compiler file table. |
| [72-16947-59c70ba](72-16947-59c70ba/CLAUDE_REPRO_STEPS.md) | [#16947](https://github.com/web-infra-dev/rspack/pull/16947) | `59c70ba` | Replacing a child context with its parent clears the last removal time and revives a cached manifest entry. |
| [73-16958-2b79256](73-16958-2b79256/CLAUDE_REPRO_STEPS.md) | [#16958](https://github.com/web-infra-dev/rspack/pull/16958) | `2b79256` | A five-second timeout lets the mid-registration test pass a watcher known to omit the edited file's timestamp. |
| [74-16770-6580852](74-16770-6580852/CLAUDE_REPRO_STEPS.md) | [#16770](https://github.com/web-infra-dev/rspack/pull/16770) | `6580852` | An ignored sibling file disables a package whose main field explicitly selects a directory. |
| [75-16770-6580852](75-16770-6580852/CLAUDE_REPRO_STEPS.md) | [#16770](https://github.com/web-infra-dev/rspack/pull/16770) | `6580852` | An imports array disables a browser implementation that the same external request resolves to directly. |
| [76-16947-ffd8e69](76-16947-ffd8e69/CLAUDE_REPRO_STEPS.md) | [#16947](https://github.com/web-infra-dev/rspack/pull/16947) | `ffd8e69` | Moving an intermediate package and withdrawing its nested context leaves a deleted template in the emitted manifest. |
| [77-16947-ffd8e69](77-16947-ffd8e69/CLAUDE_REPRO_STEPS.md) | [#16947](https://github.com/web-infra-dev/rspack/pull/16947) | `ffd8e69` | Withdrawing resolver misses under a retained context calls the JS ignore predicate again for each path and parent. |
| [78-16947-ffd8e69](78-16947-ffd8e69/CLAUDE_REPRO_STEPS.md) | [#16947](https://github.com/web-infra-dev/rspack/pull/16947) | `ffd8e69` | Withdrawing a linked file subscription makes a still-existing file read as absent to its retained missing subscription. |
| [79-16958-a75c2bf](79-16958-a75c2bf/CLAUDE_REPRO_STEPS.md) | [#16958](https://github.com/web-infra-dev/rspack/pull/16958) | `a75c2bf` | A new event from the parent scan lets the child removal-time test pass after the watcher clears the timestamp. |
| [80-16947-a81df46](80-16947-a81df46/CLAUDE_REPRO_STEPS.md) | [#16947](https://github.com/web-infra-dev/rspack/pull/16947) | `a81df46` | Saving a nested template during its initial context scan leaves the emitted asset stale. |
| [81-16947-a81df46](81-16947-a81df46/CLAUDE_REPRO_STEPS.md) | [#16947](https://github.com/web-infra-dev/rspack/pull/16947) | `a81df46` | Restoring an absent context as a directory symlink still emits a fallback after unrelated source rebuilds. |
| [82-16947-a81df46](82-16947-a81df46/CLAUDE_REPRO_STEPS.md) | [#16947](https://github.com/web-infra-dev/rspack/pull/16947) | `a81df46` | Rewatching an unchanged Linux context replaces every child inotify watch and can lose a real edit. |
| [83-16947-a81df46](83-16947-a81df46/CLAUDE_REPRO_STEPS.md) | [#16947](https://github.com/web-infra-dev/rspack/pull/16947) | `a81df46` | Registering many missing dependencies in one parent takes quadratic grouping work and delays the first notification. |
| [84-16972-ad59dcc](84-16972-ad59dcc/CLAUDE_REPRO_STEPS.md) | [#16972](https://github.com/web-infra-dev/rspack/pull/16972) | `ad59dcc` | A queued scan event can make the nested-context withdrawal test pass a watcher that retains a deleted template. |
| [85-16972-1954e50](85-16972-1954e50/CLAUDE_REPRO_STEPS.md) | [#16972](https://github.com/web-infra-dev/rspack/pull/16972) | `1954e50` | A delayed directory backfill can still make the nested-context withdrawal test pass after the disk marker callback. |
| [86-16997-f500d0f](86-16997-f500d0f/CLAUDE_REPRO_STEPS.md) | [#16997](https://github.com/web-infra-dev/rspack/pull/16997) | `f500d0f` | Moving a generated tree hides the arrival of a missing dependency after its watch moves down the tree. |
| [87-16997-f500d0f](87-16997-f500d0f/CLAUDE_REPRO_STEPS.md) | [#16997](https://github.com/web-infra-dev/rspack/pull/16997) | `f500d0f` | Removing a context containing a symlink stops edits to a retained source file from being reported. |
| [88-16997-f500d0f](88-16997-f500d0f/CLAUDE_REPRO_STEPS.md) | [#16997](https://github.com/web-infra-dev/rspack/pull/16997) | `f500d0f` | Saving a template after the scan visited it and before its directory watch is installed loses the context change. |
| [89-16997-aab1b64](89-16997-aab1b64/CLAUDE_REPRO_STEPS.md) | [#16997](https://github.com/web-infra-dev/rspack/pull/16997) | `aab1b64` | Unlinking a scanned directory symlink stops updates from an explicitly retained source file. |
| [90-16997-aab1b64](90-16997-aab1b64/CLAUDE_REPRO_STEPS.md) | [#16997](https://github.com/web-infra-dev/rspack/pull/16997) | `aab1b64` | Replacing a context at the inotify quota fails even though the new set fits. |
| [91-16997-aab1b64](91-16997-aab1b64/CLAUDE_REPRO_STEPS.md) | [#16997](https://github.com/web-infra-dev/rspack/pull/16997) | `aab1b64` | Initial watch registration delays the first edit in a large context. |
| [92-16997-aab1b64](92-16997-aab1b64/CLAUDE_REPRO_STEPS.md) | [#16997](https://github.com/web-infra-dev/rspack/pull/16997) | `aab1b64` | Registering files in many distinct directories repeatedly searches occupied watch slots. |
| [93-16997-4e181e1](93-16997-4e181e1/CLAUDE_REPRO_STEPS.md) | [#16997](https://github.com/web-infra-dev/rspack/pull/16997) | `4e181e1` | Moving a watched directory away and back can lose later edits to the restored inode. |
| [94-16997-4e181e1](94-16997-4e181e1/CLAUDE_REPRO_STEPS.md) | [#16997](https://github.com/web-infra-dev/rspack/pull/16997) | `4e181e1` | Registering multiple directory aliases per physical target repeatedly copies the alias table. |
| [95-16997-4e181e1](95-16997-4e181e1/CLAUDE_REPRO_STEPS.md) | [#16997](https://github.com/web-infra-dev/rspack/pull/16997) | `4e181e1` | Cleaning unregistered output files delays the next source edit by sweeping all active watches on every removal. |
| [96-16997-a11bac6](96-16997-a11bac6/CLAUDE_REPRO_STEPS.md) | [#16997](https://github.com/web-infra-dev/rspack/pull/16997) | `a11bac6` | New logical aliases of a common package directory repeatedly copy its existing names. |
| [97-16997-a11bac6](97-16997-a11bac6/CLAUDE_REPRO_STEPS.md) | [#16997](https://github.com/web-infra-dev/rspack/pull/16997) | `a11bac6` | Renaming unrelated ordinary files delays the next source edit by scanning retained context subdirectories. |
| [98-16997-a11bac6](98-16997-a11bac6/CLAUDE_REPRO_STEPS.md) | [#16997](https://github.com/web-infra-dev/rspack/pull/16997) | `a11bac6` | Removing a child with its own aliases misses the retained parent directory alias and leaves the emitted manifest stale. |
| [99-16997-a11bac6](99-16997-a11bac6/CLAUDE_REPRO_STEPS.md) | [#16997](https://github.com/web-infra-dev/rspack/pull/16997) | `a11bac6` | An extra unrelated rename at the eviction cap reinstalls every live directory watch. |
| [100-16961-bddafe5](100-16961-bddafe5/CLAUDE_REPRO_STEPS.md) | [#16961](https://github.com/web-infra-dev/rspack/pull/16961) | `bddafe5` | Cloning or posting the module resolution record throws when it contains lazy package metadata. |
| [101-16961-bddafe5](101-16961-bddafe5/CLAUDE_REPRO_STEPS.md) | [#16961](https://github.com/web-infra-dev/rspack/pull/16961) | `bddafe5` | Node's console.dir prints empty or placeholder values for package metadata. |
| [102-17007-d942151](102-17007-d942151/CLAUDE_REPRO_STEPS.md) | [#17007](https://github.com/web-infra-dev/rspack/pull/17007) | `d942151` | Retrying a missing generated directory can leave its parent unwatched and suppress the module’s return. |
| [103-17010-5d63be2](103-17010-5d63be2/CLAUDE_REPRO_STEPS.md) | [#17010](https://github.com/web-infra-dev/rspack/pull/17010) | `5d63be2` | Withdrawing the last file in fresh directories retains stale entries in the native watcher's ancestor index. |
| [104-17010-5d63be2](104-17010-5d63be2/CLAUDE_REPRO_STEPS.md) | [#17010](https://github.com/web-infra-dev/rspack/pull/17010) | `5d63be2` | The staged timestamp snapshot reports a recreated directory as absent until its event is processed. |
| [105-17010-5d63be2](105-17010-5d63be2/CLAUDE_REPRO_STEPS.md) | [#17010](https://github.com/web-infra-dev/rspack/pull/17010) | `5d63be2` | Moving a missing dependency to the file set in the same update marks an intervening write as already reported. |
| [106-17011-b4b36ce](106-17011-b4b36ce/CLAUDE_REPRO_STEPS.md) | [#17011](https://github.com/web-infra-dev/rspack/pull/17011) | `b4b36ce` | Constructing a resolver with a filesystem that borrows a local counter no longer compiles. |
| [107-17011-b4b36ce](107-17011-b4b36ce/CLAUDE_REPRO_STEPS.md) | [#17011](https://github.com/web-infra-dev/rspack/pull/17011) | `b4b36ce` | Allocative snapshots stop counting the buffers owned by a resolver’s in-memory filesystem. |
| [108-17010-2884057](108-17010-2884057/CLAUDE_REPRO_STEPS.md) | [#17010](https://github.com/web-infra-dev/rspack/pull/17010) | `2884057` | Retiring the parent context while a missing dependency becomes a file loses its previously reported mtime. |
| [109-17010-2884057](109-17010-2884057/CLAUDE_REPRO_STEPS.md) | [#17010](https://github.com/web-infra-dev/rspack/pull/17010) | `2884057` | The staged timestamp table reports a recreated explicit file as absent while its native event is pending. |
| [110-17010-5727c9d](110-17010-5727c9d/CLAUDE_REPRO_STEPS.md) | [#17010](https://github.com/web-infra-dev/rspack/pull/17010) | `5727c9d` | Switching a deleted file to a missing dependency in one update retains its old timestamp. |
| [111-17010-5727c9d](111-17010-5727c9d/CLAUDE_REPRO_STEPS.md) | [#17010](https://github.com/web-infra-dev/rspack/pull/17010) | `5727c9d` | A context with a trailing slash suppresses the separate timestamp entry for a known directory. |
| [112-17010-caff48e](112-17010-caff48e/CLAUDE_REPRO_STEPS.md) | [#17010](https://github.com/web-infra-dev/rspack/pull/17010) | `caff48e` | Withdrawing a context replaced by a directory symlink erases the members of a retained nested context. |
| [113-17010-caff48e](113-17010-caff48e/CLAUDE_REPRO_STEPS.md) | [#17010](https://github.com/web-infra-dev/rspack/pull/17010) | `caff48e` | An old directory observation overrides a newer registration that confirmed the same path is absent. |
| [114-17010-38e0282](114-17010-38e0282/CLAUDE_REPRO_STEPS.md) | [#17010](https://github.com/web-infra-dev/rspack/pull/17010) | `38e0282` | Withdrawing a symlink context after materializing its target drops a file covered by the retained parent. |
| [115-17010-38e0282](115-17010-38e0282/CLAUDE_REPRO_STEPS.md) | [#17010](https://github.com/web-infra-dev/rspack/pull/17010) | `38e0282` | A missing directory context with a trailing slash causes the bare key for an existing file to report absence. |
| [116-17010-2484651](116-17010-2484651/CLAUDE_REPRO_STEPS.md) | [#17010](https://github.com/web-infra-dev/rspack/pull/17010) | `2484651` | Withdrawing an explicit child context adds an ignored intermediate directory to the nested watcher list. |
| [117-17010-2484651](117-17010-2484651/CLAUDE_REPRO_STEPS.md) | [#17010](https://github.com/web-infra-dev/rspack/pull/17010) | `2484651` | A regular file replacing a removed directory symlink inherits the old link timestamp in the staged snapshot. |
| [118-17010-92ce145](118-17010-92ce145/CLAUDE_REPRO_STEPS.md) | [#17010](https://github.com/web-infra-dev/rspack/pull/17010) | `92ce145` | Switching a watched child to its grandparent loses the file's live safe time across the new context scan. |
| [119-17010-92ce145](119-17010-92ce145/CLAUDE_REPRO_STEPS.md) | [#17010](https://github.com/web-infra-dev/rspack/pull/17010) | `92ce145` | Withdrawing an outer context reverts an already observed symlink timestamp while the link context remains active. |
| [120-17010-4049f79](120-17010-4049f79/CLAUDE_REPRO_STEPS.md) | [#17010](https://github.com/web-infra-dev/rspack/pull/17010) | `4049f79` | Adding and dropping a directory symlink context erases the scanned timestamp of a retained missing dependency. |
| [121-17010-4049f79](121-17010-4049f79/CLAUDE_REPRO_STEPS.md) | [#17010](https://github.com/web-infra-dev/rspack/pull/17010) | `4049f79` | A directory removed during an async ignore callback is published as present when demotion resumes. |
| [122-17035-5fdeebf](122-17035-5fdeebf/CLAUDE_REPRO_STEPS.md) | [#17035](https://github.com/web-infra-dev/rspack/pull/17035) | `5fdeebf` | An initially absent overlapping context appears before its parent scans, but its files remain missing from the scan result. |
| [123-17035-38703cc](123-17035-38703cc/CLAUDE_REPRO_STEPS.md) | [#17035](https://github.com/web-infra-dev/rspack/pull/17035) | `38703cc` | Completion of a retired scan clears a replacement watcher's live observation of a created directory. |
| [124-17035-38703cc](124-17035-38703cc/CLAUDE_REPRO_STEPS.md) | [#17035](https://github.com/web-infra-dev/rspack/pull/17035) | `38703cc` | Context rescans repeatedly report an unchanged missing dependency as newly created. |
| [125-17035-5667cf0](125-17035-5667cf0/CLAUDE_REPRO_STEPS.md) | [#17035](https://github.com/web-infra-dev/rspack/pull/17035) | `5667cf0` | A newly watched parent directory replays an already-reported change to a retained file. |
| [126-17035-a8ab309](126-17035-a8ab309/CLAUDE_REPRO_STEPS.md) | [#17035](https://github.com/web-infra-dev/rspack/pull/17035) | `a8ab309` | A context scan reports an existing file with a case-variant subscription as removed on case-insensitive APFS. |
| [127-17035-a8ab309](127-17035-a8ab309/CLAUDE_REPRO_STEPS.md) | [#17035](https://github.com/web-infra-dev/rspack/pull/17035) | `a8ab309` | An in-flight directory recovery reports a generated file as removed when a rebuild subscribes to it after the directory listing. |
| [128-17035-5aa1d03](128-17035-5aa1d03/CLAUDE_REPRO_STEPS.md) | [#17035](https://github.com/web-infra-dev/rspack/pull/17035) | `5aa1d03` | A file already watched as missing receives a false remove when a rebuild promotes it to a file during a recovery scan. |
| [129-17035-f1a8e7e](129-17035-f1a8e7e/CLAUDE_REPRO_STEPS.md) | [#17035](https://github.com/web-infra-dev/rspack/pull/17035) | `f1a8e7e` | A change between a loader's read and watch registration can leave a stale bundle with the new scanner. |
| [130-17035-5644a10](130-17035-5644a10/CLAUDE_REPRO_STEPS.md) | [#17035](https://github.com/web-infra-dev/rspack/pull/17035) | `5644a10` | After dropping a context but retaining a sibling file, a subsequent build can miss an edit or creation before watch registration and keep a stale bundle. |
| [131-17035-3951788](131-17035-3951788/CLAUDE_REPRO_STEPS.md) | [#17035](https://github.com/web-infra-dev/rspack/pull/17035) | `3951788` | A newly subscribed symlink in an already scanned directory misses an external target edit during the build. |
| [132-17035-3951788](132-17035-3951788/CLAUDE_REPRO_STEPS.md) | [#17035](https://github.com/web-infra-dev/rspack/pull/17035) | `3951788` | Registering one ordinary file waits for a separate JavaScript ignore call for every sibling before delivering its initial change. |
| [133-17035-3951788](133-17035-3951788/CLAUDE_REPRO_STEPS.md) | [#17035](https://github.com/web-infra-dev/rspack/pull/17035) | `3951788` | A template deleted between a loader reading its directory and subscribing to it as a context remains in the emitted manifest. |
| [134-17035-3951788](134-17035-3951788/CLAUDE_REPRO_STEPS.md) | [#17035](https://github.com/web-infra-dev/rspack/pull/17035) | `3951788` | Deleting 1,024 more siblings during a build erases the removal needed when a loader first subscribes to a deleted file. |
| [135-17035-b9eaff8](135-17035-b9eaff8/CLAUDE_REPRO_STEPS.md) | [#17035](https://github.com/web-infra-dev/rspack/pull/17035) | `b9eaff8` | At 256 subdirectories below the sole context subscription, a file changed before registration is scanned but does not trigger a rebuild. |
| [136-17035-823d61b](136-17035-823d61b/CLAUDE_REPRO_STEPS.md) | [#17035](https://github.com/web-infra-dev/rspack/pull/17035) | `823d61b` | On Windows a dot component in the subscribed context prevents a pre-registration edit from reaching it, even one directory below the root. |
| [137-17035-f939a4c](137-17035-f939a4c/CLAUDE_REPRO_STEPS.md) | [#17035](https://github.com/web-infra-dev/rspack/pull/17035) | `f939a4c` | On Linux a newly created optional file is scanned but its missing dependency receives no notification when the subscription contains /./ or an extra slash. |
| [138-17035-f939a4c](138-17035-f939a4c/CLAUDE_REPRO_STEPS.md) | [#17035](https://github.com/web-infra-dev/rspack/pull/17035) | `f939a4c` | Publishing a prepared optional directory by rename before registration can leave the fallback in the bundle. |
| [139-17035-f939a4c](139-17035-f939a4c/CLAUDE_REPRO_STEPS.md) | [#17035](https://github.com/web-infra-dev/rspack/pull/17035) | `f939a4c` | Attaching a context to an already scanned directory misses a change to the directory's own mtime during the build. |
| [140-17035-dd718ed](140-17035-dd718ed/CLAUDE_REPRO_STEPS.md) | [#17035](https://github.com/web-infra-dev/rspack/pull/17035) | `dd718ed` | After a template is removed before initial watch registration, an automatic rebuild reports the context as changed but exports a stale context timestamp. |
| [141-17035-854e7ac](141-17035-854e7ac/CLAUDE_REPRO_STEPS.md) | [#17035](https://github.com/web-infra-dev/rspack/pull/17035) | `854e7ac` | A deletion below an implicitly watched subdirectory can leave a recursive context timestamp older than a cached manifest read. |
| [142-17035-f4df827](142-17035-f4df827/CLAUDE_REPRO_STEPS.md) | [#17035](https://github.com/web-infra-dev/rspack/pull/17035) | `f4df827` | A deletion between reading a child directory mtime and installing its watch leaves the recursive manifest cache stale. |
| [143-17146-e3da332](143-17146-e3da332/CLAUDE_REPRO_STEPS.md) | [#17146](https://github.com/web-infra-dev/rspack/pull/17146) | `e3da332` | A parent segment in a top-level directory symlink makes the watcher report edits to an unrelated directory. |
| [144-17146-e3da332](144-17146-e3da332/CLAUDE_REPRO_STEPS.md) | [#17146](https://github.com/web-infra-dev/rspack/pull/17146) | `e3da332` | A retained top-level file symlink keeps reporting its former target after an atomic retarget. |
| [145-17146-e3da332](145-17146-e3da332/CLAUDE_REPRO_STEPS.md) | [#17146](https://github.com/web-infra-dev/rspack/pull/17146) | `e3da332` | An injected logical-path event under a fixed symlink no longer invalidates its file subscription. |
| [146-17146-e3da332](146-17146-e3da332/CLAUDE_REPRO_STEPS.md) | [#17146](https://github.com/web-infra-dev/rspack/pull/17146) | `e3da332` | A missing dependency reached through a fixed symlink masks the initial removal of an explicit context. |
| [147-17146-42c52c8](147-17146-42c52c8/CLAUDE_REPRO_STEPS.md) | [#17146](https://github.com/web-infra-dev/rspack/pull/17146) | `42c52c8` | Removing an intermediate directory in a fixed context symlink target hides its disappearance and reports unrelated edits. |
| [148-17146-90bd2f1](148-17146-90bd2f1/CLAUDE_REPRO_STEPS.md) | [#17146](https://github.com/web-infra-dev/rspack/pull/17146) | `90bd2f1` | Withdrawing files below one shared directory symlink repeatedly scans its remaining subscribers. |
| [149-17146-2f507cd](149-17146-2f507cd/CLAUDE_REPRO_STEPS.md) | [#17146](https://github.com/web-infra-dev/rspack/pull/17146) | `2f507cd` | Adding aliases for a recently edited file replays one change per alias to every alias. |
| [150-17174-2ce74f4](150-17174-2ce74f4/CLAUDE_REPRO_STEPS.md) | [#17174](https://github.com/web-infra-dev/rspack/pull/17174) | `2ce74f4` | A single directory symlink below 64 nested subdirectories fails to resolve and caches the unresolved logical path. |
| [151-16683-a5176af](151-16683-a5176af/CLAUDE_REPRO_STEPS.md) | [#16683](https://github.com/web-infra-dev/rspack/pull/16683) | `a5176af` | A tsconfig package extends loses its package map from the resolution dependencies. |
| [152-16683-a5176af](152-16683-a5176af/CLAUDE_REPRO_STEPS.md) | [#16683](https://github.com/web-infra-dev/rspack/pull/16683) | `a5176af` | A shared tsconfig cache reuses the preset selected by another package map. |
| [153-16683-a5176af](153-16683-a5176af/CLAUDE_REPRO_STEPS.md) | [#16683](https://github.com/web-infra-dev/rspack/pull/16683) | `a5176af` | A package imports alias fails for a file-valued package map entry. |
| [154-16683-a5176af](154-16683-a5176af/CLAUDE_REPRO_STEPS.md) | [#16683](https://github.com/web-infra-dev/rspack/pull/16683) | `a5176af` | A self-reference resolves to a different package than Node.js with the same package map. |
| [155-17343-04c4c09](155-17343-04c4c09/CLAUDE_REPRO_STEPS.md) | [#17343](https://github.com/web-infra-dev/rspack/pull/17343) | `04c4c09` | Retargeting a directory symlink silences edits to a separately watched file in the original directory on Linux. |
| [156-17343-fe886b0](156-17343-fe886b0/CLAUDE_REPRO_STEPS.md) | [#17343](https://github.com/web-infra-dev/rspack/pull/17343) | `fe886b0` | Registering one large Linux context scans the growing watch map for every discovered child directory. |
| [157-17344-40be3ee](157-17344-40be3ee/CLAUDE_REPRO_STEPS.md) | [#17344](https://github.com/web-infra-dev/rspack/pull/17344) | `40be3ee` | Restoring a moved intermediate directory loses a pending file subscription. |
| [158-17344-40be3ee](158-17344-40be3ee/CLAUDE_REPRO_STEPS.md) | [#17344](https://github.com/web-infra-dev/rspack/pull/17344) | `40be3ee` | Ignoring only the intermediate directory name loses a pending file subscription. |
| [159-17344-07c299d](159-17344-07c299d/CLAUDE_REPRO_STEPS.md) | [#17344](https://github.com/web-infra-dev/rspack/pull/17344) | `07c299d` | Restoring a directory symlink loses a pending subscription below the link on Linux. |
| [160-17344-2f5e717](160-17344-2f5e717/CLAUDE_REPRO_STEPS.md) | [#17344](https://github.com/web-infra-dev/rspack/pull/17344) | `2f5e717` | Creating an intermediate directory during initial Linux watch registration loses the pending file notification. |
| [161-17344-102e13a](161-17344-102e13a/CLAUDE_REPRO_STEPS.md) | [#17344](https://github.com/web-infra-dev/rspack/pull/17344) | `102e13a` | Moving a generated directory during watch registration makes later Linux watch requests fail. |
| [162-17344-102e13a](162-17344-102e13a/CLAUDE_REPRO_STEPS.md) | [#17344](https://github.com/web-infra-dev/rspack/pull/17344) | `102e13a` | A second watch request fails to pick up the newly created external target of a dangling directory symlink. |
| [163-17344-0ad3d64](163-17344-0ad3d64/CLAUDE_REPRO_STEPS.md) | [#17344](https://github.com/web-infra-dev/rspack/pull/17344) | `0ad3d64` | A successful retry misses files in a generated directory restored before the retry. |
| [164-17344-0ad3d64](164-17344-0ad3d64/CLAUDE_REPRO_STEPS.md) | [#17344](https://github.com/web-infra-dev/rspack/pull/17344) | `0ad3d64` | Creating a dangling link after subscribing can leave its external target unwatched on subsequent registration. |
| [165-17360-b7e4ca1](165-17360-b7e4ca1/CLAUDE_REPRO_STEPS.md) | [#17360](https://github.com/web-infra-dev/rspack/pull/17360) | `b7e4ca1` | Missing sibling directories repeatedly reinstall the same recursive Linux watch. |
| [166-17360-b7e4ca1](166-17360-b7e4ca1/CLAUDE_REPRO_STEPS.md) | [#17360](https://github.com/web-infra-dev/rspack/pull/17360) | `b7e4ca1` | A dangling symlink parent with waiting children fails subsequent Linux `FsWatcher::watch()` with `PathNotFound`. |
| [167-17360-b7e4ca1](167-17360-b7e4ca1/CLAUDE_REPRO_STEPS.md) | [#17360](https://github.com/web-infra-dev/rspack/pull/17360) | `b7e4ca1` | Re-arming descendants of a removed recursive watch scans them with `initial = true` and emits a spurious directory change on Linux. |
| [168-17360-731cf32](168-17360-731cf32/CLAUDE_REPRO_STEPS.md) | [#17360](https://github.com/web-infra-dev/rspack/pull/17360) | `731cf32` | Creating a symlink to an already watched directory stops a retained real-path subscription from reporting edits on Linux. |
| [169-17360-731cf32](169-17360-731cf32/CLAUDE_REPRO_STEPS.md) | [#17360](https://github.com/web-infra-dev/rspack/pull/17360) | `731cf32` | Re-arming an already-watched nested subdirectory in the same `TreeScanner` pass drops initial `attach_events` for a newly subscribed parent context on Linux. |
| [170-17383-2ed9452](170-17383-2ed9452/CLAUDE_REPRO_STEPS.md) | [#17383](https://github.com/web-infra-dev/rspack/pull/17383) | `2ed9452` | Adding a file symlink silences sibling edits under an existing directory symlink on Linux. |
| [171-17383-90391d4](171-17383-90391d4/CLAUDE_REPRO_STEPS.md) | [#17383](https://github.com/web-infra-dev/rspack/pull/17383) | `90391d4` | An ignored file symlink target in a search-only directory breaks the next Linux watch cycle. |
| [172-17383-a880376](172-17383-a880376/CLAUDE_REPRO_STEPS.md) | [#17383](https://github.com/web-infra-dev/rspack/pull/17383) | `a880376` | A context file symlink prevents recursive watches from being restored on Linux and macOS. |
| [173-17382-512a4c8](173-17382-512a4c8/CLAUDE_REPRO_STEPS.md) | [#17382](https://github.com/web-infra-dev/rspack/pull/17382) | `512a4c8` | Re-registering a recovered file symlink on Linux drops the target watch even with an empty dependency delta. |
| [174-17383-a880376](174-17383-a880376/CLAUDE_REPRO_STEPS.md) | [#17383](https://github.com/web-infra-dev/rspack/pull/17383) | `a880376` | Watching a context file symlink as a file dependency suppresses context notification on external target edits. |
| [175-17383-a880376](175-17383-a880376/CLAUDE_REPRO_STEPS.md) | [#17383](https://github.com/web-infra-dev/rspack/pull/17383) | `a880376` | A non-ignored file symlink target in a search-only external directory breaks the next Linux watch cycle. |
| [176-17408-1fa1c16](176-17408-1fa1c16/CLAUDE_REPRO_STEPS.md) | [#17408](https://github.com/web-infra-dev/rspack/pull/17408) | `1fa1c16` | Recreating a directory symlink target's parent loses recovery on the next Linux watch cycle. |
| [177-17408-d539a0c](177-17408-d539a0c/CLAUDE_REPRO_STEPS.md) | [#17408](https://github.com/web-infra-dev/rspack/pull/17408) | `d539a0c` | Adding a context file symlink into a replaced temporary parent skips watching it and misses target edits on Linux. |
| [178-17495-f55301f](178-17495-f55301f/CLAUDE_REPRO_STEPS.md) | [#17495](https://github.com/web-infra-dev/rspack/pull/17495) | `f55301f` | Switching a parent symlink back before regenerating a file leaves the watcher listening to the previous directory. |
| [179-17495-fa9b33b](179-17495-fa9b33b/CLAUDE_REPRO_STEPS.md) | [#17495](https://github.com/web-infra-dev/rspack/pull/17495) | `fa9b33b` | Switching back while the entire output directory is missing loses notification of its regenerated file. |
| [180-17495-fa9b33b](180-17495-fa9b33b/CLAUDE_REPRO_STEPS.md) | [#17495](https://github.com/web-infra-dev/rspack/pull/17495) | `fa9b33b` | Switching back through a stable symlink alias leaves the file subscription on the previous version. |
| [181-17495-d9746db](181-17495-d9746db/CLAUDE_REPRO_STEPS.md) | [#17495](https://github.com/web-infra-dev/rspack/pull/17495) | `d9746db` | Switching back while a directory or file symlink is dangling keeps the watcher on the previous version. |
| [182-17495-271ca5a](182-17495-271ca5a/CLAUDE_REPRO_STEPS.md) | [#17495](https://github.com/web-infra-dev/rspack/pull/17495) | `271ca5a` | Recreating a file symlink after a parent switch reports the restoration but loses later source edits. |
| [183-17495-271ca5a](183-17495-271ca5a/CLAUDE_REPRO_STEPS.md) | [#17495](https://github.com/web-infra-dev/rspack/pull/17495) | `271ca5a` | Recreating a directory symlink below a switched parent loses both the restoration and later file edits. |
| [184-17496-d7481de](184-17496-d7481de/CLAUDE_REPRO_STEPS.md) | [#17496](https://github.com/web-infra-dev/rspack/pull/17496) | `d7481de` | Switching back to a missing directory loses its recovery and keeps the previous directory active. |
| [185-17496-d7481de](185-17496-d7481de/CLAUDE_REPRO_STEPS.md) | [#17496](https://github.com/web-infra-dev/rspack/pull/17496) | `d7481de` | Switching a watched directory back through a stable alias leaves the watcher on the previous target. |
| [186-17496-ab5e959](186-17496-ab5e959/CLAUDE_REPRO_STEPS.md) | [#17496](https://github.com/web-infra-dev/rspack/pull/17496) | `ab5e959` | Retargeting an intermediate symlink reports a switch but keeps watching the previous directory. |
| [187-17496-ab5e959](187-17496-ab5e959/CLAUDE_REPRO_STEPS.md) | [#17496](https://github.com/web-infra-dev/rspack/pull/17496) | `ab5e959` | An unreachable directory symlink adds an unrelated directory to the snapshot and reports its edits. |
| [188-17495-21e6180](188-17495-21e6180/CLAUDE_REPRO_STEPS.md) | [#17495](https://github.com/web-infra-dev/rspack/pull/17495) | `21e6180` | Restoring a real package directory after unlinking it leaves the watcher on the temporary target. |
| [189-17495-21e6180](189-17495-21e6180/CLAUDE_REPRO_STEPS.md) | [#17495](https://github.com/web-infra-dev/rspack/pull/17495) | `21e6180` | Moving a package containing a file symlink back after a parent switch reports recovery but misses later edits. |
| [190-17496-5c1670a](190-17496-5c1670a/CLAUDE_REPRO_STEPS.md) | [#17496](https://github.com/web-infra-dev/rspack/pull/17496) | `5c1670a` | Creating a missing parent component leaves a directory link unmonitored. |
| [191-17496-5c1670a](191-17496-5c1670a/CLAUDE_REPRO_STEPS.md) | [#17496](https://github.com/web-infra-dev/rspack/pull/17496) | `5c1670a` | Restoring a real directory after a temporary symlink leaves the watcher on the temporary target. |
| [192-17496-5c1670a](192-17496-5c1670a/CLAUDE_REPRO_STEPS.md) | [#17496](https://github.com/web-infra-dev/rspack/pull/17496) | `5c1670a` | A missing directory that appears as a symlink keeps watching its first destination after a switch. |
| [193-17499-de16060](193-17499-de16060/CLAUDE_REPRO_STEPS.md) | [#17499](https://github.com/web-infra-dev/rspack/pull/17499) | `de16060` | An edit inside an ignored output directory under a directory symlink triggers a context change on macOS. |
| [194-17499-de16060](194-17499-de16060/CLAUDE_REPRO_STEPS.md) | [#17499](https://github.com/web-infra-dev/rspack/pull/17499) | `de16060` | Directory symlinks exhaust the shared FSEvents path limit and silence an independent file symlink. |
| [195-17499-007b9ab](195-17499-007b9ab/CLAUDE_REPRO_STEPS.md) | [#17499](https://github.com/web-infra-dev/rspack/pull/17499) | `007b9ab` | One watcher’s directory symlinks prevent a second watcher from starting on macOS. |
| [196-17496-5a5b147](196-17496-5a5b147/CLAUDE_REPRO_STEPS.md) | [#17496](https://github.com/web-infra-dev/rspack/pull/17496) | `5a5b147` | Restoring a missing ancestor as a symlink leaves the watched subdirectory on its first destination. |
| [197-17496-5a5b147](197-17496-5a5b147/CLAUDE_REPRO_STEPS.md) | [#17496](https://github.com/web-infra-dev/rspack/pull/17496) | `5a5b147` | Creating a missing directory before two parent segments leaves the restored target unwatched. |
| [198-17496-5a5b147](198-17496-5a5b147/CLAUDE_REPRO_STEPS.md) | [#17496](https://github.com/web-infra-dev/rspack/pull/17496) | `5a5b147` | Scanning a missing intermediate directory turns a link change into a removal. |
| [199-17499-007b9ab](199-17499-007b9ab/CLAUDE_REPRO_STEPS.md) | [#17499](https://github.com/web-infra-dev/rspack/pull/17499) | `007b9ab` | After a real directory replaces a symlink, edits to its former target still invalidate the context on macOS. |
| [200-17564-dcb8a5b](200-17564-dcb8a5b/CLAUDE_REPRO_STEPS.md) | [#17564](https://github.com/web-infra-dev/rspack/pull/17564) | `dcb8a5b` | Moving in an ancestor directory that already contains a symlink hop leaves a pending file subscription unrefreshed. |
| [201-17564-dcb8a5b](201-17564-dcb8a5b/CLAUDE_REPRO_STEPS.md) | [#17564](https://github.com/web-infra-dev/rspack/pull/17564) | `dcb8a5b` | Stale cached symlink content suppresses a same-mtime retarget back to the original target. |
| [202-17661-0282d3d](202-17661-0282d3d/CLAUDE_REPRO_STEPS.md) | [#17661](https://github.com/web-infra-dev/rspack/pull/17661) | `0282d3d` | Reading timestamps in a Rust aggregate callback deadlocks the watcher and prevents close from completing. |
| [203-17692-19adbfa](203-17692-19adbfa/CLAUDE_REPRO_STEPS.md) | [#17692](https://github.com/web-infra-dev/rspack/pull/17692) | `19adbfa` | On Linux, restoring read access to a newly created context directory leaves its children unwatched. |
| [204-17692-7dabdeb](204-17692-7dabdeb/CLAUDE_REPRO_STEPS.md) | [#17692](https://github.com/web-infra-dev/rspack/pull/17692) | `7dabdeb` | Adding a sibling subscription during directory recovery causes a false remove callback for a restored, continuously watched file. |
| [205-17692-0edc773](205-17692-0edc773/CLAUDE_REPRO_STEPS.md) | [#17692](https://github.com/web-infra-dev/rspack/pull/17692) | `0edc773` | Restoring search permission on a parent leaves the child context unwatched on Linux. |
| [206-17692-c5c8a51](206-17692-c5c8a51/CLAUDE_REPRO_STEPS.md) | [#17692](https://github.com/web-infra-dev/rspack/pull/17692) | `c5c8a51` | Early restart in `check_before_apply` downgrades a queued `Initial` rescan during `stat_accepted_entries` to `Incremental`, leaving an existing subdirectory unwatched. |
| [207-17759-217cead](207-17759-217cead/CLAUDE_REPRO_STEPS.md) | [#17759](https://github.com/web-infra-dev/rspack/pull/17759) | `217cead` | Promoting a file watch to a context reports an unchanged directory symlink and invalidates its parent. |
| [208-17759-217cead](208-17759-217cead/CLAUDE_REPRO_STEPS.md) | [#17759](https://github.com/web-infra-dev/rspack/pull/17759) | `217cead` | A delayed removal makes Linux context registration fail and lose edits under a surviving directory symlink. |
| [209-17759-217cead](209-17759-217cead/CLAUDE_REPRO_STEPS.md) | [#17759](https://github.com/web-infra-dev/rspack/pull/17759) | `217cead` | Promoting a context with cyclic workspace links indexes the root package again and reports a change for the cyclic alias. |
| [210-17759-1e1a817](210-17759-1e1a817/CLAUDE_REPRO_STEPS.md) | [#17759](https://github.com/web-infra-dev/rspack/pull/17759) | `1e1a817` | After context promotion, restoring read access recovers old files but leaves new files unwatched on Linux. |
| [211-17759-1e1a817](211-17759-1e1a817/CLAUDE_REPRO_STEPS.md) | [#17759](https://github.com/web-infra-dev/rspack/pull/17759) | `1e1a817` | Replacing a cached child between attachment and rescan silently loses its snapshot and subsequent edits on Linux. |
| [212-17759-1e1a817](212-17759-1e1a817/CLAUDE_REPRO_STEPS.md) | [#17759](https://github.com/web-infra-dev/rspack/pull/17759) | `1e1a817` | Replacing a cached child with a link to an ignored sibling causes edits there to invalidate the context on Linux. |
| [213-17780-c675c13](213-17780-c675c13/CLAUDE_REPRO_STEPS.md) | [#17780](https://github.com/web-infra-dev/rspack/pull/17780) | `c675c13` | The private graph engine emits a masked removal, watches an ignored ancestor and retains a deleted file timestamp across batch updates. |
| [214-17780-a11ffb1](214-17780-a11ffb1/CLAUDE_REPRO_STEPS.md) | [#17780](https://github.com/web-infra-dev/rspack/pull/17780) | `a11ffb1` | The private graph engine reports a restored directory as removed when registering a context before OS notifications arrive. |
| [215-17780-6ff0454](215-17780-6ff0454/CLAUDE_REPRO_STEPS.md) | [#17780](https://github.com/web-infra-dev/rspack/pull/17780) | `6ff0454` | An early scan emits a masked removal, a rejected parent stays watched and directory recovery drops a missing file notification. |
| [216-17780-06ccaa9](216-17780-06ccaa9/CLAUDE_REPRO_STEPS.md) | [#17780](https://github.com/web-infra-dev/rspack/pull/17780) | `06ccaa9` | Missing subscriptions suppress a required directory removal, fail to mask a trailing slash context and leave an ignored subtree watched. |
| [217-17781-fefc43b](217-17781-fefc43b/CLAUDE_REPRO_STEPS.md) | [#17781](https://github.com/web-infra-dev/rspack/pull/17781) | `fefc43b` | The graph watcher delivers edits to a withdrawn file and leaves watch pending when a directory disappears during its first scan. |
| [218-17780-d93a7a3](218-17780-d93a7a3/CLAUDE_REPRO_STEPS.md) | [#17780](https://github.com/web-infra-dev/rspack/pull/17780) | `d93a7a3` | The graph loses a context removal across an ignored directory and masks a file removal when a separate missing path ends in a slash. |
| [219-17781-88012df](219-17781-88012df/CLAUDE_REPRO_STEPS.md) | [#17781](https://github.com/web-infra-dev/rspack/pull/17781) | `88012df` | The Node binding delivers a withdrawn file and omits two removal notifications. Cancelling an initial scan also leaves the Rust watch future pending. |
| [220-17781-b46c84c](220-17781-b46c84c/CLAUDE_REPRO_STEPS.md) | [#17781](https://github.com/web-infra-dev/rspack/pull/17781) | `b46c84c` | NativeWatcher sends new-file events and registration errors to the previous callbacks and misses a parent change across an ignored directory. |
| [221-17781-f62b145](221-17781-f62b145/CLAUDE_REPRO_STEPS.md) | [#17781](https://github.com/web-infra-dev/rspack/pull/17781) | `f62b145` | A failed watch update silences a retained dependency or reports an unchanged file when an edit arrives during registration. |
| [222-17782-1bf3645](222-17782-1bf3645/CLAUDE_REPRO_STEPS.md) | [#17782](https://github.com/web-infra-dev/rspack/pull/17782) | `1bf3645` | Switching the default watcher loses context and symlink notifications and reports a deletion after a failed watch. |
| [223-17782-52ea611](223-17782-52ea611/CLAUDE_REPRO_STEPS.md) | [#17782](https://github.com/web-infra-dev/rspack/pull/17782) | `52ea611` | The default watcher misses an aged file moved in during initial scanning and reports changes for ignored edits and deep descendants of missing paths. |
| [224-17782-41bcbb0](224-17782-41bcbb0/CLAUDE_REPRO_STEPS.md) | [#17782](https://github.com/web-infra-dev/rspack/pull/17782) | `41bcbb0` | Quickly replacing a missing dependency with a different entry type reports a deletion even though the snapshot contains the replacement. |
| [225-17782-1861474](225-17782-1861474/CLAUDE_REPRO_STEPS.md) | [#17782](https://github.com/web-infra-dev/rspack/pull/17782) | `1861474` | With overlapping file and directory subscriptions, a fast file-to-directory swap delivers a stale context removal after the replacement. |
| [226-17782-b83c74a](226-17782-b83c74a/CLAUDE_REPRO_STEPS.md) | [#17782](https://github.com/web-infra-dev/rspack/pull/17782) | `b83c74a` | Replacing a directory retained by another subscription delivers a stale context removal after recovery. |
| [227-17782-09b9394](227-17782-09b9394/CLAUDE_REPRO_STEPS.md) | [#17782](https://github.com/web-infra-dev/rspack/pull/17782) | `09b9394` | Moving a populated directory into a watched context omits the change callback for files with preserved timestamps. |
| [228-17831-52dc298](228-17831-52dc298/CLAUDE_REPRO_STEPS.md) | [#17831](https://github.com/web-infra-dev/rspack/pull/17831) | `52dc298` | Retargeting a context file symlink drops its timestamp and hides its subsequent removal. |
| [229-17831-52dc298](229-17831-52dc298/CLAUDE_REPRO_STEPS.md) | [#17831](https://github.com/web-infra-dev/rspack/pull/17831) | `52dc298` | An injected change for a virtual child no longer invalidates a directly watched directory symlink. |
| [230-17831-52dc298](230-17831-52dc298/CLAUDE_REPRO_STEPS.md) | [#17831](https://github.com/web-infra-dev/rspack/pull/17831) | `52dc298` | Rewatching a symlink replaced with the same old mtime still reports edits to the former target. |
| [231-17831-24e63a6](231-17831-24e63a6/CLAUDE_REPRO_STEPS.md) | [#17831](https://github.com/web-infra-dev/rspack/pull/17831) | `24e63a6` | A delayed symlink resolution overwrites a fresh subscription to the same logical file. |
| [232-17831-24e63a6](232-17831-24e63a6/CLAUDE_REPRO_STEPS.md) | [#17831](https://github.com/web-infra-dev/rspack/pull/17831) | `24e63a6` | Injecting a virtual child through a directory alias leaks the physical path and can invalidate the wrong directories. |
| [233-17831-136dacb](233-17831-136dacb/CLAUDE_REPRO_STEPS.md) | [#17831](https://github.com/web-infra-dev/rspack/pull/17831) | `136dacb` | One injected virtual child notifies both a directory alias and its parent and duplicates the raw callback. |
| [234-17831-136dacb](234-17831-136dacb/CLAUDE_REPRO_STEPS.md) | [#17831](https://github.com/web-infra-dev/rspack/pull/17831) | `136dacb` | A virtual change through a directory alias is replayed when its unchanged physical directory is added later. |
| [235-17831-d473e07](235-17831-d473e07/CLAUDE_REPRO_STEPS.md) | [#17831](https://github.com/web-infra-dev/rspack/pull/17831) | `d473e07` | A retained file symlink continues to invalidate the build when its logical path becomes ignored. |
| [236-17831-d473e07](236-17831-d473e07/CLAUDE_REPRO_STEPS.md) | [#17831](https://github.com/web-infra-dev/rspack/pull/17831) | `d473e07` | A context file symlink adds the external target and its unrelated siblings to the public timestamp table. |
| [237-17831-e5578a6](237-17831-e5578a6/CLAUDE_REPRO_STEPS.md) | [#17831](https://github.com/web-infra-dev/rspack/pull/17831) | `e5578a6` | Deleting a symlink target reports the link as changed when the context was registered first. |
| [238-17831-e5578a6](238-17831-e5578a6/CLAUDE_REPRO_STEPS.md) | [#17831](https://github.com/web-infra-dev/rspack/pull/17831) | `e5578a6` | An initially dangling file symlink invalidates the unchanged directory of its absent target. |
| [239-17831-301e493](239-17831-301e493/CLAUDE_REPRO_STEPS.md) | [#17831](https://github.com/web-infra-dev/rspack/pull/17831) | `301e493` | Adding a symlink to an already watched target changes how its deletion is classified. |
| [240-17831-301e493](240-17831-301e493/CLAUDE_REPRO_STEPS.md) | [#17831](https://github.com/web-infra-dev/rspack/pull/17831) | `301e493` | An initially dangling directory symlink invalidates the unchanged parent of its target. |
| [241-17831-301e493](241-17831-301e493/CLAUDE_REPRO_STEPS.md) | [#17831](https://github.com/web-infra-dev/rspack/pull/17831) | `301e493` | Rebinding a retained symlink replays an edit already consumed through the physical target. |
| [242-17965-5bdb469](242-17965-5bdb469/CLAUDE_REPRO_STEPS.md) | [#17965](https://github.com/web-infra-dev/rspack/pull/17965) | `5bdb469` | Polling stops reporting file edits after a temporary loss of directory read permission. |
| [243-17965-5bdb469](243-17965-5bdb469/CLAUDE_REPRO_STEPS.md) | [#17965](https://github.com/web-infra-dev/rspack/pull/17965) | `5bdb469` | Polling emits changes for an unchanged directory registered as a missing dependency. |
| [244-17831-697f46d](244-17831-697f46d/CLAUDE_REPRO_STEPS.md) | [#17831](https://github.com/web-infra-dev/rspack/pull/17831) | `697f46d` | Swapping the destinations of two retained symlinks replays a consumed edit during re-registration. |
| [245-17831-697f46d](245-17831-697f46d/CLAUDE_REPRO_STEPS.md) | [#17831](https://github.com/web-infra-dev/rspack/pull/17831) | `697f46d` | A retained symlink replays a consumed event when its new chain includes an already watched hop. |
| [246-17831-f0c6fc5](246-17831-f0c6fc5/CLAUDE_REPRO_STEPS.md) | [#17831](https://github.com/web-infra-dev/rspack/pull/17831) | `f0c6fc5` | An edit during an asynchronous symlink swap can fall between the old and new subscriptions. |
| [247-17831-f0c6fc5](247-17831-f0c6fc5/CLAUDE_REPRO_STEPS.md) | [#17831](https://github.com/web-infra-dev/rspack/pull/17831) | `f0c6fc5` | A cached symlink loop changes the initial classification of a missing child with registration order. |
| [248-17831-f0c6fc5](248-17831-f0c6fc5/CLAUDE_REPRO_STEPS.md) | [#17831](https://github.com/web-infra-dev/rspack/pull/17831) | `f0c6fc5` | Breaking a symlink cycle can turn a real deletion into a change when a child is also subscribed. |
| [249-17965-e5e92fe](249-17965-e5e92fe/CLAUDE_REPRO_STEPS.md) | [#17965](https://github.com/web-infra-dev/rspack/pull/17965) | `e5e92fe` | Polling reports an unchanged file after its file subscription is withdrawn while its missing subscription remains. |
| [250-17831-f907f0e](250-17831-f907f0e/CLAUDE_REPRO_STEPS.md) | [#17831](https://github.com/web-infra-dev/rspack/pull/17831) | `f907f0e` | Injecting a change for an existing file symlink in a watched directory no longer invalidates the directory. |
| [251-17831-f907f0e](251-17831-f907f0e/CLAUDE_REPRO_STEPS.md) | [#17831](https://github.com/web-infra-dev/rspack/pull/17831) | `f907f0e` | An injected virtual child of a nested directory symlink also invalidates its independently watched outer alias. |
| [252-17831-f907f0e](252-17831-f907f0e/CLAUDE_REPRO_STEPS.md) | [#17831](https://github.com/web-infra-dev/rspack/pull/17831) | `f907f0e` | An injected event through an unreachable symlink reports a removal for an unrelated missing dependency. |
| [253-17965-2edb8d4](253-17965-2edb8d4/CLAUDE_REPRO_STEPS.md) | [#17965](https://github.com/web-infra-dev/rspack/pull/17965) | `2edb8d4` | Parent polling keeps discarding slower child scans after read permission returns. |
| [254-17965-2edb8d4](254-17965-2edb8d4/CLAUDE_REPRO_STEPS.md) | [#17965](https://github.com/web-infra-dev/rspack/pull/17965) | `2edb8d4` | Checking for unreadable directories after every scan slows native watch registration even with polling off. |
| [255-17965-c9a1877](255-17965-c9a1877/CLAUDE_REPRO_STEPS.md) | [#17965](https://github.com/web-infra-dev/rspack/pull/17965) | `c9a1877` | Polling misses the deletion of a newly registered file read during a rebuild. |
| [256-17831-33c4652](256-17831-33c4652/CLAUDE_REPRO_STEPS.md) | [#17831](https://github.com/web-infra-dev/rspack/pull/17831) | `33c4652` | A directory symlink switched during initial registration leaves the watcher on the old directory. |
| [257-17831-33c4652](257-17831-33c4652/CLAUDE_REPRO_STEPS.md) | [#17831](https://github.com/web-infra-dev/rspack/pull/17831) | `33c4652` | A non-UTF-8 symlink destination aborts registration even when an ignore function excludes the link. |
| [258-17831-33c4652](258-17831-33c4652/CLAUDE_REPRO_STEPS.md) | [#17831](https://github.com/web-infra-dev/rspack/pull/17831) | `33c4652` | A file symlink retargeted to the same path with a trailing slash retains an unreachable target. |
| [259-17965-04ef29d](259-17965-04ef29d/CLAUDE_REPRO_STEPS.md) | [#17965](https://github.com/web-infra-dev/rspack/pull/17965) | `04ef29d` | Moving a generated file from missing to files between polls emits a false deletion batch. |
| [260-17965-e99ec92](260-17965-e99ec92/CLAUDE_REPRO_STEPS.md) | [#17965](https://github.com/web-infra-dev/rspack/pull/17965) | `e99ec92` | A deferred missing check emits a false deletion when a file is promoted during a poll and its parent temporarily lacks search permission. |
| [261-17965-fefe672](261-17965-fefe672/CLAUDE_REPRO_STEPS.md) | [#17965](https://github.com/web-infra-dev/rspack/pull/17965) | `fefe672` | A genuine pre-registration deletion is lost after temporary EACCES in both native and polling modes. |
| [262-18043-afe2ed4](262-18043-afe2ed4/CLAUDE_REPRO_STEPS.md) | [#18043](https://github.com/web-infra-dev/rspack/pull/18043) | `afe2ed4` | Promoting a missing dependency drops a deletion before the first scan. |
| [263-18043-afe2ed4](263-18043-afe2ed4/CLAUDE_REPRO_STEPS.md) | [#18043](https://github.com/web-infra-dev/rspack/pull/18043) | `afe2ed4` | A delayed initial scan reports an unchanged file after overlapping missing and file subscriptions. |
| [264-17966-25f51e9](264-17966-25f51e9/CLAUDE_REPRO_STEPS.md) | [#17966](https://github.com/web-infra-dev/rspack/pull/17966) | `25f51e9` | Renaming a folded ancestor directory drops removal events and leaves stale time info on macOS. |
| [265-17966-25f51e9](265-17966-25f51e9/CLAUDE_REPRO_STEPS.md) | [#17966](https://github.com/web-infra-dev/rspack/pull/17966) | `25f51e9` | Deleting a symlinked directory is missed when its canonical target is under a folded recursive root on macOS. |
| [266-17966-25f51e9](266-17966-25f51e9/CLAUDE_REPRO_STEPS.md) | [#17966](https://github.com/web-infra-dev/rspack/pull/17966) | `25f51e9` | `reduce_plan` skips active auxiliary parent watches with empty values and over-merges into shared ancestors on macOS. |
| [267-17965-6999de4](267-17965-6999de4/CLAUDE_REPRO_STEPS.md) | [#17965](https://github.com/web-infra-dev/rspack/pull/17965) | `6999de4` | Without polling, an edit before registration produces no invalidation when the initial listing succeeds but the file stat returns EACCES. |
| [268-17965-6999de4](268-17965-6999de4/CLAUDE_REPRO_STEPS.md) | [#17965](https://github.com/web-infra-dev/rspack/pull/17965) | `6999de4` | Polling misses a generated dependency deleted and registered before the next scan. |
| [269-17965-c2713cc](269-17965-c2713cc/CLAUDE_REPRO_STEPS.md) | [#17965](https://github.com/web-infra-dev/rspack/pull/17965) | `c2713cc` | Polling misses a symlink switch between equal-mtime targets and reports edits to an unfollowed target. |
| [270-17966-b313158](270-17966-b313158/CLAUDE_REPRO_STEPS.md) | [#17966](https://github.com/web-infra-dev/rspack/pull/17966) | `b313158` | Folding direct macOS watches loses a queued deletion and keeps the old file timestamp. |
| [271-17966-2b38b57](271-17966-2b38b57/CLAUDE_REPRO_STEPS.md) | [#17966](https://github.com/web-infra-dev/rspack/pull/17966) | `2b38b57` | Narrowing a recursive macOS watch loses a retained file’s queued deletion. Includes the reverse transition from case 270. |
| [272-17966-2b38b57](272-17966-2b38b57/CLAUDE_REPRO_STEPS.md) | [#17966](https://github.com/web-infra-dev/rspack/pull/17966) | `2b38b57` | Renaming a folded macOS directory by case alone causes later edits to go unnoticed. |
| [273-17966-b0979a9](273-17966-b0979a9/CLAUDE_REPRO_STEPS.md) | [#17966](https://github.com/web-infra-dev/rspack/pull/17966) | `b0979a9` | Files created in already-watched macOS directories while the plan folds into a recursive parent never reach the watcher; no delayed callback needed. |
| [274-17831-d27fa7d](274-17831-d27fa7d/CLAUDE_REPRO_STEPS.md) | [#17831](https://github.com/web-infra-dev/rspack/pull/17831) | `d27fa7d` | With polling enabled, one write to a file symlink target produces two separate batches for its watched context. |
| [275-17966-b0979a9](275-17966-b0979a9/CLAUDE_REPRO_STEPS.md) | [#17966](https://github.com/web-infra-dev/rspack/pull/17966) | `b0979a9` | Replacing a folded macOS directory with a symlink disables a separate recursive watch on the symlink target. |
| [276-17966-ba2ccd1](276-17966-ba2ccd1/CLAUDE_REPRO_STEPS.md) | [#17966](https://github.com/web-infra-dev/rspack/pull/17966) | `ba2ccd1` | Replacing a folded package directory with a symlink to an empty directory emits a spurious watcher error for the last missing child. |

At `3951788`, all four compiler scenarios in case 130 rebuild to the new contents with the integrated scanner.

At `5644a10`, all four compiler scenarios from case 129 rebuild to the new contents after integration. Case 130 adds a prior context-removal round.

At `f1a8e7e`, the recovery scenarios in cases 127 and 128 pass, including the controls for real edits and removals.

At `5aa1d03`, case 127 passes when the generated path has no earlier subscription. Case 128 exercises its earlier missing subscription.

At `a8ab309`, cases 122–125 pass. The retained file in case 125 stays quiet until its next edit.

At `5667cf0`, cases 122–124 pass the Watchpack and merge-base controls.

At `38703cc`, case 122 matches both its merge-base and Watchpack controls.

At `4049f79`, cases 78 (PR #17010), 103–105 and 108–119 match their merge-base controls.

At `42632ec`, case 120 also matches the Rspack merge base. [Case 121 with the pinned Watchpack 2.6.4 control](121-17010-4049f79/watchpack-42632ec/CLAUDE_REPRO_STEPS.md) still differs on the staged Rspack state.

At `92ce145`, cases 78 (PR #17010), 103–105 and 108–117 match their merge-base controls.

At `2484651`, cases 78 (PR #17010), 103–105 and 108–115 match their merge-base controls.

At `38e0282`, cases 78 (PR #17010), 103–105 and 108–113 match their merge-base controls.

At `caff48e`, cases 78 (PR #17010), 103–105 and 108–111 all match their merge-base controls.

At `5727c9d`, the original inputs for cases 78 (PR #17010), 103–105, 108 and 109 all match their merge-base controls.

On [#17010](https://github.com/web-infra-dev/rspack/pull/17010) at `2884057`, the original inputs for cases 103–105 match their controls. [Case 78’s linked-file input](78-16947-ffd8e69/pr-17010/CLAUDE_REPRO_STEPS.md) also applies to that revision’s staged subscription state.

Cases [05](05-16803-79f0b66/CLAUDE_REPRO_STEPS.md#verified-on-pr-16997) and [16](16-16803-1eb9e4f/CLAUDE_REPRO_STEPS.md#verified-on-pr-16997) also reproduce on [#16997](https://github.com/web-infra-dev/rspack/pull/16997) at `f500d0f`.

Cases 01 and 02 support checking saved evidence with Node.js 22 or newer.

```sh
node <case-dir>/verify.mjs
```

To repeat the live comparisons for PR #16770, follow one case's setup and run the four verifiers with the downloaded bindings.

```sh
node 01-16770-6580852/verify.mjs --live "$work/base/$file" "$work/head/$file"
node 02-16770-6580852/verify.mjs --live "$work/base/$file" "$work/head/$file"
node 74-16770-6580852/verify.mjs --live "$work/base/$file" "$work/head/$file"
node 75-16770-6580852/verify.mjs --live "$work/base/$file" "$work/head/$file"
```

## Repeating the native watcher comparisons

Run on Linux x86-64 with glibc and Node.js 22. Cases 04 and 08 use an unprivileged user. Case 05 uses a private user namespace and util-linux `unshare`. The following commands run cases 03–06 against the first reviewed revision from the repository root.

```sh
gh run download 44908894098 -R web-infra-dev/rspack -n bindings-x86_64-unknown-linux-gnu -D base
gh run download 44974533703 -R web-infra-dev/rspack -n bindings-x86_64-unknown-linux-gnu -D head
node 03-16803-79f0b66/verify.mjs
node 04-16803-79f0b66/verify.mjs
node 05-16803-79f0b66/verify.mjs
node 06-16803-79f0b66/verify.mjs
```

Cases 07–09 compare the same base with the later PR revision `8103c48`. Each case also has standalone setup instructions.

```sh
gh run download 45013328192 -R web-infra-dev/rspack -n bindings-x86_64-unknown-linux-gnu -D head-8103c48
file=rspack.linux-x64-gnu.node
node 07-16803-8103c48/verify.mjs "base/$file" "head-8103c48/$file"
node 08-16803-8103c48/verify.mjs "base/$file" "head-8103c48/$file"
node 08-16803-8103c48/concurrent-edits.mjs "base/$file" "head-8103c48/$file"
node 09-16803-8103c48/verify.mjs "base/$file" "head-8103c48/$file"
```

## Repeating the PR 17007 comparisons

Use the Linux x64 glibc binding and Node.js 22. The checked revisions were merge base `76104e68ee5c1147adacc7f2033fcc8a51954368` and PR head `d94215103e3a6585e019ebc50515864b9c4fdd8b`. Separate Linux worktrees and separate Cargo target directories produced the two development bindings with Rust `nightly-2026-11-13`, the dev profile, `DISABLE_PLUGIN=1`, `CARGO_INCREMENTAL=0` and `CARGO_PROFILE_DEV_DEBUG=0`. Their SHA-256 digests were `a4edcc819c5b5903301b198d50a8270eaca6992829de413db4ea1a43c235953d` and `fca18d2781081cc771b2145fb4a8b34696d0fc541647118a92833d0aabdb9924`, respectively.

The optimized CI pair provides downloadable binaries. The PR job checked out the head directly. The control predates two documentation-only commits. [Control checkout](https://github.com/web-infra-dev/rspack/actions/runs/46799275243/job/143181235256) · [Changes between the control and merge base](https://github.com/web-infra-dev/rspack/compare/84628c28a3a19bcc82a431ad80a49301965305d7...76104e68ee5c1147adacc7f2033fcc8a51954368) · [PR checkout](https://github.com/web-infra-dev/rspack/actions/runs/46805373135/job/143201948234)

| CI artifact | Commit | Binding SHA-256 |
| --- | --- | --- |
| [Control](https://github.com/web-infra-dev/rspack/actions/runs/46799275243/artifacts/15566260812) | `84628c28a3a19bcc82a431ad80a49301965305d7` | `54fefe309e02c027f218ec98e27d893b25b299523a9a58d95b5f4d04cd0a525e` |
| [PR](https://github.com/web-infra-dev/rspack/actions/runs/46805373135/artifacts/15568027807) | `d94215103e3a6585e019ebc50515864b9c4fdd8b` | `bc1021e0f332b361706c01424a40cbc0fabfdfe926269fcac35c2517e577ef09` |

From the reproduction repository root, fetch the binaries. Each case listed below includes its command.

```sh
gh run download 46799275243 -R web-infra-dev/rspack -n bindings-x86_64-unknown-linux-gnu -D base-17007
gh run download 46805373135 -R web-infra-dev/rspack -n bindings-x86_64-unknown-linux-gnu -D head-17007
```

- [03. Retained source and stale compiled output](03-16803-79f0b66/CLAUDE_REPRO_STEPS.md#verified-on-pr-17007) and [07. Retained recursive ancestor](07-16803-8103c48/CLAUDE_REPRO_STEPS.md#verified-on-pr-17007)
- [08. Edits during a mode change](08-16803-8103c48/CLAUDE_REPRO_STEPS.md#verified-on-pr-17007) and [04. Failed recursive upgrade](04-16803-79f0b66/CLAUDE_REPRO_STEPS.md#verified-on-pr-17007)
- [102. Recovery when a generated directory moves during registration](102-17007-d942151/CLAUDE_REPRO_STEPS.md)
- [09. Bulk mode-change timings](09-16803-8103c48/CLAUDE_REPRO_STEPS.md#verified-on-pr-17007)

### PR 17360 at c4d2f25

[Recursive parent reinstallation](165-17360-b7e4ca1/CLAUDE_REPRO_STEPS.md#rechecked-on-c4d2f25) returned to the base syscall count. The [dangling parent error](166-17360-b7e4ca1/CLAUDE_REPRO_STEPS.md) and [extra context change](167-17360-b7e4ca1/CLAUDE_REPRO_STEPS.md) still reproduced on this head.

### PR 17360 at 27e79d6

The [dangling parent case](166-17360-b7e4ca1/CLAUDE_REPRO_STEPS.md#rechecked-on-27e79d6) passed on both revisions. The [extra context change](167-17360-b7e4ca1/CLAUDE_REPRO_STEPS.md#rechecked-on-27e79d6) still reproduced in three runs on the head.

### PR 17383 at f9e30c4

After merging `#17401` (`4d05e41`), [case 172](172-17383-a880376/CLAUDE_REPRO_STEPS.md) passed on both revisions on Linux. [Case 174](174-17383-a880376/CLAUDE_REPRO_STEPS.md#rechecked-on-f9e30c4) and [case 175](175-17383-a880376/CLAUDE_REPRO_STEPS.md#rechecked-on-f9e30c4) still reproduced identically on `f9e30c4`.

### PR 17408 at d539a0c

[Case 176](176-17408-1fa1c16/CLAUDE_REPRO_STEPS.md#rechecked-on-d539a0c) passed on both revisions for both `retained` and `dir-to-missing` modes on Linux. [Case 177](177-17408-d539a0c/CLAUDE_REPRO_STEPS.md) reproduced in three consecutive runs on `d539a0c`.
| [277-17966-a14850d](277-17966-a14850d/CLAUDE_REPRO_STEPS.md) | [#17966](https://github.com/web-infra-dev/rspack/pull/17966) | `a14850d` | Retained macOS files lose queued deletions at the new 20 → 21 and 21 → 1 watch transitions. |
| [278-17832-f7cc5cc](278-17832-f7cc5cc/CLAUDE_REPRO_STEPS.md) | [#17832](https://github.com/web-infra-dev/rspack/pull/17832) | `f7cc5cc` | Sibling subdirectories do not share `SymlinkScope`, double-claiming targets and triggering O(2^k) time-info blowup on linked workspaces. |
| [279-17832-f7cc5cc](279-17832-f7cc5cc/CLAUDE_REPRO_STEPS.md) | [#17832](https://github.com/web-infra-dev/rspack/pull/17832) | `f7cc5cc` | Atomically replacing the first queued `SymlinkScope` waiter with a regular file permanently strands remaining waiters after the owner symlink is removed. |
| [280-17832-f7cc5cc](280-17832-f7cc5cc/CLAUDE_REPRO_STEPS.md) | [#17832](https://github.com/web-infra-dev/rspack/pull/17832) | `f7cc5cc` | Directory symlinks created inside an already-watched context after initial scan are never followed. |
| [281-17832-f7cc5cc](281-17832-f7cc5cc/CLAUDE_REPRO_STEPS.md) | [#17832](https://github.com/web-infra-dev/rspack/pull/17832) | `f7cc5cc` | An ignored file below a nested directory symlink triggers a rebuild and appears in the snapshot. |
| [282-17832-f7cc5cc](282-17832-f7cc5cc/CLAUDE_REPRO_STEPS.md) | [#17832](https://github.com/web-infra-dev/rspack/pull/17832) | `f7cc5cc` | Switching the watch root between mutually linked packages drops notifications through the surviving root. |
| [283-17832-f7cc5cc](283-17832-f7cc5cc/CLAUDE_REPRO_STEPS.md) | [#17832](https://github.com/web-infra-dev/rspack/pull/17832) | `f7cc5cc` | Unique shortcuts to grandchildren cause exponential snapshot growth with just one symlink per target. |
| [284-17966-bdc339c](284-17966-bdc339c/CLAUDE_REPRO_STEPS.md) | [#17966](https://github.com/web-infra-dev/rspack/pull/17966) | `bdc339c` | A macOS fold misses changed file contents when a directory replacement preserves the file mtime. |
| [285-17832-0d6ee85](285-17832-0d6ee85/CLAUDE_REPRO_STEPS.md) | [#17832](https://github.com/web-infra-dev/rspack/pull/17832) | `0d6ee85` | Moving the watched root up from a child to its parent leaves two owners for a single directory symlink target. |
| [286-17966-b57e5b7](286-17966-b57e5b7/CLAUDE_REPRO_STEPS.md) | [#17966](https://github.com/web-infra-dev/rspack/pull/17966) | `b57e5b7` | On macOS, unlinking a symlink that replaced a watched directory leaves a stale file entry and emits no removal. |
| [287-17966-b57e5b7](287-17966-b57e5b7/CLAUDE_REPRO_STEPS.md) | [#17966](https://github.com/web-infra-dev/rspack/pull/17966) | `b57e5b7` | Watching a sibling file and a nested context on Windows blocks renaming the parent until the watcher closes. |
| [288-17832-528e7e3](288-17832-528e7e3/CLAUDE_REPRO_STEPS.md) | [#17832](https://github.com/web-infra-dev/rspack/pull/17832) | `528e7e3` | Replacing a followed directory symlink with a real directory during an in-place directory swap leaves `DirNode` stuck watching the old symlink target. |
| [289-17832-528e7e3](289-17832-528e7e3/CLAUDE_REPRO_STEPS.md) | [#17832](https://github.com/web-infra-dev/rspack/pull/17832) | `528e7e3` | Re-watching a file-pinned directory with directory symlinks passes `real_path: None` in `start_descending`, emitting spurious raw change events for untouched target files. |
| [290-17966-f3992e1](290-17966-f3992e1/CLAUDE_REPRO_STEPS.md) | [#17966](https://github.com/web-infra-dev/rspack/pull/17966) | `f3992e1` | A macOS watch misses unlink after a directory becomes a symlink when no shared recursive root covers the logical parent. |
| [291-17966-f3992e1](291-17966-f3992e1/CLAUDE_REPRO_STEPS.md) | [#17966](https://github.com/web-infra-dev/rspack/pull/17966) | `f3992e1` | Widening a macOS recursive watch loses a queued directory replacement when the file mtime is preserved. |
| [292-18134-51864a9](292-18134-51864a9/CLAUDE_REPRO_STEPS.md) | [#18134](https://github.com/web-infra-dev/rspack/pull/18134) | `51864a9` | Replacing a directory symlink with a real directory leaves a same-named subdirectory watched on the old target, missing edits on Linux. |
| [293-17832-dfda15f](293-17832-dfda15f/CLAUDE_REPRO_STEPS.md) | [#17832](https://github.com/web-infra-dev/rspack/pull/17832) | `dfda15f` | Retargeting or replacing a waiting `SymlinkScope` directory symlink silently drops notifications in polling mode and in-place directory swaps. |
| [294-17832-dfda15f](294-17832-dfda15f/CLAUDE_REPRO_STEPS.md) | [#17832](https://github.com/web-infra-dev/rspack/pull/17832) | `dfda15f` | Upgrading a file-watched directory to a context watch emits spurious raw change events for untouched files inside followed symlink targets. |
| [295-18134-9bffecb](295-18134-9bffecb/CLAUDE_REPRO_STEPS.md) | [#18134](https://github.com/web-infra-dev/rspack/pull/18134) | `9bffecb` | Replacing a watched symlink to an empty directory with an empty real directory emits no callback and leaves the context safe time unchanged on Linux. |
| [296-18134-d703d6a](296-18134-d703d6a/CLAUDE_REPRO_STEPS.md) | [#18134](https://github.com/web-infra-dev/rspack/pull/18134) | `d703d6a` | A delayed self-removal handler reports the recovered subtree twice, delivering a second aggregate even after rearming the watcher. |
| [297-17832-2ce1b9f](297-17832-2ce1b9f/CLAUDE_REPRO_STEPS.md) | [#17832](https://github.com/web-infra-dev/rspack/pull/17832) | `2ce1b9f` | Single-chain child context loses `SymlinkScope` priority when parent already owns the target, dropping notifications for the child context. |
| [298-18134-f6f63e4](298-18134-f6f63e4/CLAUDE_REPRO_STEPS.md) | [#18134](https://github.com/web-infra-dev/rspack/pull/18134) | `f6f63e4` | Withdrawing a sibling while a parent stat is pending leaves the retained directory on its old snapshot and misses subsequent edits. |
| [299-17832-25ad87e](299-17832-25ad87e/CLAUDE_REPRO_STEPS.md) | [#17832](https://github.com/web-infra-dev/rspack/pull/17832) | `25ad87e` | Watching a parent and child together leaves a sibling symlink subscription alive after unwatch and loses edits when the path becomes a real directory. |
| [300-17832-25ad87e](300-17832-25ad87e/CLAUDE_REPRO_STEPS.md) | [#17832](https://github.com/web-infra-dev/rspack/pull/17832) | `25ad87e` | A single atomic directory symlink retarget produces two aggregate callbacks when the child poll finishes before the parent scan. |
| [301-17832-25ad87e](301-17832-25ad87e/CLAUDE_REPRO_STEPS.md) | [#17832](https://github.com/web-infra-dev/rspack/pull/17832) | `25ad87e` | Adding an explicit child context promotes its waiting symlink with the inherited parent start time, emitting spurious change events on the parent. |
| [302-17832-25ad87e](302-17832-25ad87e/CLAUDE_REPRO_STEPS.md) | [#17832](https://github.com/web-infra-dev/rspack/pull/17832) | `25ad87e` | Unwatching an ancestor releases its symlink target before unwinding child directories, falsely promoting a waiting descendant symlink and wiping its file timestamp. |
| [303-18134-2ef8a6b](303-18134-2ef8a6b/CLAUDE_REPRO_STEPS.md) | [#18134](https://github.com/web-infra-dev/rspack/pull/18134) | `2ef8a6b` | Withdrawing a sibling and a context in two updates loses edits under a continuously watched descendant. |
| [304-18134-2ef8a6b](304-18134-2ef8a6b/CLAUDE_REPRO_STEPS.md) | [#18134](https://github.com/web-infra-dev/rspack/pull/18134) | `2ef8a6b` | A pending removal produces a spurious change for a file subscribed only after the directory was replaced. |
| [305-18134-4d81a7e](305-18134-4d81a7e/CLAUDE_REPRO_STEPS.md) | [#18134](https://github.com/web-infra-dev/rspack/pull/18134) | `4d81a7e` | Permission recovery notifies before the existing files are scanned. |
| [306-18134-4d81a7e](306-18134-4d81a7e/CLAUDE_REPRO_STEPS.md) | [#18134](https://github.com/web-infra-dev/rspack/pull/18134) | `4d81a7e` | A macOS rename destination becomes Change instead of Create. |
| [307-18134-4d81a7e](307-18134-4d81a7e/CLAUDE_REPRO_STEPS.md) | [#18134](https://github.com/web-infra-dev/rspack/pull/18134) | `4d81a7e` | Unrelated watched directories slow down ordinary file notifications. |
| [308-18134-f038c7d](308-18134-f038c7d/CLAUDE_REPRO_STEPS.md) | [#18134](https://github.com/web-infra-dev/rspack/pull/18134) | `f038c7d` | Coalescing a create with a handled removal sweeps the replacement directory again and emits a second aggregate. |
| [309-18046-7f62dbe](309-18046-7f62dbe/CLAUDE_REPRO_STEPS.md) | [#18046](https://github.com/web-infra-dev/rspack/pull/18046) | `7f62dbe` | A later context subscription misses a deletion under a known sibling directory. |
| [310-18046-7f62dbe](310-18046-7f62dbe/CLAUDE_REPRO_STEPS.md) | [#18046](https://github.com/web-infra-dev/rspack/pull/18046) | `7f62dbe` | Replacing an empty missing-dependency directory with a populated directory of the same age goes unnoticed. |
| [311-18046-7f62dbe](311-18046-7f62dbe/CLAUDE_REPRO_STEPS.md) | [#18046](https://github.com/web-infra-dev/rspack/pull/18046) | `7f62dbe` | Revoking search permission on a watched context goes unnoticed when its mtime stays unchanged. |
| [312-18134-a4eff9b](312-18134-a4eff9b/CLAUDE_REPRO_STEPS.md) | [#18134](https://github.com/web-infra-dev/rspack/pull/18134) | `a4eff9b` | Unlinking a directory symlink leaves the same context present through a parent alias. |
| [313-18134-a4eff9b](313-18134-a4eff9b/CLAUDE_REPRO_STEPS.md) | [#18134](https://github.com/web-infra-dev/rspack/pull/18134) | `a4eff9b` | A missing dependency on the direct path suppresses the replacement notification for an empty context through an alias. |
| [314-18134-3b58bbe](314-18134-3b58bbe/CLAUDE_REPRO_STEPS.md) | [#18134](https://github.com/web-infra-dev/rspack/pull/18134) | `3b58bbe` | A directory swap produces an early aggregate with an incomplete snapshot and a second aggregate after the ignored check returns. |
| [315-18281-7750092](315-18281-7750092/CLAUDE_REPRO_STEPS.md) | [#18281](https://github.com/web-infra-dev/rspack/pull/18281) | `7750092` | A file alias consumes the first explicit change for a missing directory after a native metadata event. |
| [316-18281-ec0ab4d](316-18281-ec0ab4d/CLAUDE_REPRO_STEPS.md) | [#18281](https://github.com/web-infra-dev/rspack/pull/18281) | `ec0ab4d` | Polling drops a nested directory’s file timestamps without notifying the parent context when read access is revoked. |
| [317-18310-aec1678](317-18310-aec1678/CLAUDE_REPRO_STEPS.md) | [#18310](https://github.com/web-infra-dev/rspack/pull/18310) | `aec1678` | Replacing a nested directory with a symlink during its initial scan drops both deletion notifications for a separately watched file. |
| [318-18281-101953a](318-18281-101953a/CLAUDE_REPRO_STEPS.md) | [#18281](https://github.com/web-infra-dev/rspack/pull/18281) | `101953a` | Switching a directory from a missing dependency to a file dependency misses a metadata change during the build. |
| [319-18281-f28fb5c](319-18281-f28fb5c/CLAUDE_REPRO_STEPS.md) | [#18281](https://github.com/web-infra-dev/rspack/pull/18281) | `f28fb5c` | Replacing a directly watched context emits an aggregate with stale file timestamps and a second one after the scan. |
| [320-18340-f481e79](320-18340-f481e79/CLAUDE_REPRO_STEPS.md) | [#18340](https://github.com/web-infra-dev/rspack/pull/18340) | `f481e79` | Replacing a watched directory before the parent stat finishes loses both removal callbacks and omits the child from aggregates when mtime is preserved. |
| [321-18340-30dab05](321-18340-30dab05/CLAUDE_REPRO_STEPS.md) | [#18340](https://github.com/web-infra-dev/rspack/pull/18340) | `30dab05` | A same-mtime replacement during the parent’s initial scan drops both removal callbacks and the watched child from aggregates. |
| [322-18340-b558fc8](322-18340-b558fc8/CLAUDE_REPRO_STEPS.md) | [#18340](https://github.com/web-infra-dev/rspack/pull/18340) | `b558fc8` | Deleting an unreadable directory while its recovery scan is in flight leaves the watcher permanently dead. |
| [323-18340-b558fc8](323-18340-b558fc8/CLAUDE_REPRO_STEPS.md) | [#18340](https://github.com/web-infra-dev/rspack/pull/18340) | `b558fc8` | Recreating an absent watched directory with unreadable permissions emits duplicate creation events. |
| [324-18340-b558fc8](324-18340-b558fc8/CLAUDE_REPRO_STEPS.md) | [#18340](https://github.com/web-infra-dev/rspack/pull/18340) | `b558fc8` | A rapid child directory swap loses the parent's context removal callback without a separate entry subscription. |
