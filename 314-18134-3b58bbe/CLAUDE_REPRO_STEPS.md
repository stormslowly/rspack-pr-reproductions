# A directory replacement produces an aggregate before the replacement scan

[Rspack PR #18134](https://github.com/web-infra-dev/rspack/pull/18134) changes how the watcher handles directory removal. The Linux example uses native filesystem events and the public Rust FsWatcher API. No events are injected.

1. In parent mode, watch only the parent directory. Move its child ctx out and immediately move a staged directory into its place. Hold just the async ignored check for ctx.
2. In link mode, watch only the directory symlink parent/ctx with follow_symlinks disabled. Unlink it and move a staged real directory into place, leaving the former target intact. Hold async ignored checks during the swap.
3. In both delayed runs the predicate returns false after a 300 ms hold. The aggregate timeout is 50 ms. The staged tree already contains new.js before the first snapshot is read. No further writes occur until after the replacement settles.

The expected result for these inputs is one aggregate with the replacement file visible. The fast parent control releases the check immediately. Both revisions emit one aggregate in that control.

| Delayed run | Merge base | PR head |
| --- | --- | --- |
| Parent only, before release | No callback | Context removal for ctx and one aggregate for parent |
| Link only, before release | No callback | Remove and change for ctx and one aggregate for ctx |
| File timestamps before release | old.js present | Neither old.js nor new.js present |
| After release | Change for new.js and the only aggregate | Change for new.js and a second aggregate for the same watched directory |

Both revisions end with just new.js present, report a subsequent edit to it, ignore edits in the former tree and clear both indices on unwatch. The early aggregate can trigger an extra rebuild with an incomplete snapshot. Unlike case 308, this does not require replaying a sweep or reporting new.js twice.

## Run

Use separate clean Rspack worktrees at the commits below. From this case directory run the command with absolute paths.

```sh
node verify.mjs /path/to/base /path/to/head
```

- Base `c6d400c1c220c9e5d0610856359e34cca4199c2e`
- Head `3b58bbe6037d0cbfc58ac69a32eaa27f0b24acfc`
- Linux x86_64 5.15.120, Node.js 22.16.0, Rust nightly-2026-11-13, locked Cargo dependencies

The verifier builds the watcher example in each worktree and checks the observed regression. It exits successfully when the comparison matches the table. Each run uses a fresh temporary directory. Native event scheduling can affect the order of the two filesystem operations relative to event processing.
