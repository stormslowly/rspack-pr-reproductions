# A rapid directory swap loses the parent's context removal callback

Watch a parent directory with the public Rust `FsWatcher` API, with and without an additional context subscription on its child. Neither run registers a file or missing dependency. The native Linux watcher observes a real `rmdir` and a staged directory renamed into the same path. No mtime changes or injected events are needed.

An asynchronous ignore predicate returns false after holding the first check for the child. An open directory descriptor delays the kernel's self-deletion event. The probe checks that the old directory is absent from the directory timestamps while the parent check is pending. In the fast run it renames the replacement before releasing the check. In the slow control it releases the check first and waits 350 ms before the rename.

| Observation | Base | Head, slow | Head, fast |
| --- | --- | --- | --- |
| Context removal callbacks for the child | 1 | 1 | 0 |
| Child present after replacement | Yes | Yes | Yes |
| Parent aggregate includes the change | Yes | Yes | Yes |
| Edits inside the new directory reach the parent | Yes | Yes | Yes |

With both contexts watched, the child still emits its own remove before the replacement. With only the parent watched, the fast run loses the only removal signal. An ordinary change cannot convey the [null mtime for a removed context member](https://github.com/web-infra-dev/rspack/blob/b558fc882ce8f465820b3fc6d994ee3efe79f7ad/packages/rspack/src/NativeWatchFileSystem.ts#L281-L287).

After the child has marked itself absent, the [replacement check](https://github.com/web-infra-dev/rspack/blob/b558fc882ce8f465820b3fc6d994ee3efe79f7ad/crates/rspack_watcher/src/graph/engine_effects.rs#L344-L357) requires a separate entry removal subscription. The parent context still holds the old directory record. It treats the replacement as an existing directory and skips the unlink. This differs from cases 320 and 321, where the child had a separate file subscription.

## Run on Linux

Verified with Linux 5.15.120 x86_64, Node.js 24.19.0, Rust nightly-2026-11-13 and notify 9.0.0. Run from this directory. The driver builds a temporary example in each worktree, checks the regression and both timing controls, and verifies that unwatch clears both indexes.

```sh
repo="$HOME/git/rspack"
base="$repo/.codex/worktrees/review18340-324-base"
head="$repo/.codex/worktrees/review18340-324-head"
git -C "$repo" worktree add --detach "$base" 61245c5924174122b2a37fe436c9038dc3e4afbe
git -C "$repo" worktree add --detach "$head" b558fc882ce8f465820b3fc6d994ee3efe79f7ad
node verify.mjs "$base" "$head"
```
