# Adding aliases for one recently edited target repeatedly delivers the same change

One ordinary file is already watched by its absolute physical path. Fixed directory symlinks give it additional absolute logical names, like several workspace packages importing a common dependency via separate links. All symlinks exist before the first watch and remain untouched.

On Linux the probe pauses the watcher, records the build start time, edits the physical file once, waits for the original watcher to observe that write, and drains the raw event counts. The next watch registers the additional aliases with the recorded start time. No writes take place during registration or the following observation interval. Both watch calls share one raw callback counter, so switching handlers cannot hide or double-count a delivery.

| Added aliases | Merge-base alias callbacks | PR alias callbacks | PR callbacks per alias |
| ---: | ---: | ---: | ---: |
| 8 | 8 | 64 | 8 |
| 32 | 32 | 1,024 | 32 |

The original physical subscriber also receives 8 or 32 replay callbacks on head. The alias totals above exclude that subscriber. These are immediate change callbacks. The aggregated callback uses sets, so it does not expose the multiplicity. As a separate Linux control, a fresh Watchpack 2.6.4 instance and a fresh upstream instance (8e0bbf3), with the original instance closed after registration, each delivered 32 alias callbacks for 32 aliases.

Each attachment to the already known file appends the same target and change kind for replay. Each queued event then fans out to all aliases. Deduplication within one event cannot coalesce these separate queued events.

## Rerun on Linux

Use Node.js (verified with 22.16.0), Rust nightly-2026-11-13 and separate Rspack worktrees:

```sh
export RSPACK_BASE=/absolute/path/to/c70645e8e46a80870de40069262eb893dc56ecaf
export RSPACK_HEAD=/absolute/path/to/2f507cd3ec2b772375aa60a08cd98a55c5bfa618
node verify.mjs
```

The driver checks both revisions, temporarily adds the probe to the dedicated watcher test crate, builds each revision in its own target directory, and asserts the actual callback counts.
