# Native watcher notifications after the default engine switch

[Rspack #17782](https://github.com/web-infra-dev/rspack/pull/17782) switches the default Rust FsWatcher to the graph engine. Both binaries use default features. This probe calls the public Rust API directly. It does not load a Node binding or run a compilation.

## Run on Linux

Use a non-root account without permission overrides and a local filesystem with inotify. Verified with Node 22.16.0 and rustc 1.102.0-nightly (8eb778d04). Run from this case directory with a local Rspack clone containing both revisions.

```bash
repo="$HOME/git/rspack"
b="$repo/.codex/worktrees/review17782-f22d76b"
h="$repo/.codex/worktrees/review17782-1bf3645"
git -C "$repo" worktree add --detach "$b" f22d76bc30d0fb581b049da721f0b3a0b5df168b
git -C "$repo" worktree add --detach "$h" 1bf3645a344424aa979af572fd51ef5d644c1ce9
bash build.sh "$b" "$h"
node verify.mjs "$b" "$h"
```

The verifier asserts the differences observed in three consecutive runs. The first log is the merge base and the second is the PR. The vertical bar separates registration from the trigger. Run either binary directly, for example `"$h/pr17782" locked`, to see timestamps and the final marker.

Each mode creates a new watcher and a fresh temporary directory. Setup ages for 2.3 seconds to exceed the initial two-second filesystem accuracy window. The aggregate timeout is 30 ms. After the trigger the probe waits 600 ms, records timestamps, edits an independent file and observes another 450 ms. It checks marker delivery for successful registrations and verifies that no aggregate remains pending before close.

## Observations

| Mode | Trigger and expected behavior on the merge base | PR head |
| --- | --- | --- |
| missing | Register an existing src directory as a missing dependency. Delete its only child. The raw context removal identifies child.js and the aggregate marks src changed. | The child disappears from the timestamp table but neither callback fires. |
| virtual | Watch src as a context. Inject Remove for src/child.js, a virtual entry absent on disk. The context callback identifies child.js and src is marked changed. | Both notifications are missing. |
| gap | Watch src and src/skip/leaf explicitly, ignoring only src/skip. Delete leaf. The aggregate contains a deleted leaf and a changed src. | The leaf is deleted in the aggregate and missing in the timestamp table. The context callback and src change are lost. This rechecks the gap in [case 220](../220-17781-b46c84c) against the default engines. |
| locked | Register an existing context with mode 0111. Initial registration reports EACCES. No directory is deleted. | Before permissions change, EACCES is followed by a raw removal and an aggregate deletion of src. The directory timestamp still reports it present and the file remains readable by name. Restoring mode 0700 recovers child.js on head. |
| link | Enable follow_symlinks and watch a file symlink. Edit only its target outside src. The raw and aggregated events identify the alias child.js. | No notification arrives for the alias. The target is missing from the timestamp table even though reading through the link returns updated content. |

The edit control changes the child without deleting it. Both engines aggregate src, but the immediate callback changes from src to child.js. The change control injects Change for the virtual entry and both engines report the context. The direct control accepts the intermediate directory and both engines include src and leaf. Raw OS events can repeat, so the verifier checks membership for these controls.
