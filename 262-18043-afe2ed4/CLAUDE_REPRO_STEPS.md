# Promoting a missing dependency drops a deletion before the first scan

A first watch registers an absent path as missing. Its asynchronous ignore predicate waits before the directory watch is installed. A second build starts, reads a generated file and loses it to deletion. The predicate returns false and the first scan finds an empty directory. The second registration moves that path from missing to files using the actual start time of the second build.

The native binding returns as soon as it enqueues a watch, so a new build can start while registration is pending. The probe uses the first watch future to ensure that its initial scan has finished before submitting the second delta.

## Expected and observed

The second build used the file. Its deletion should invalidate the build. The merge base emits one raw removal and one aggregated removal for `promoted.js`. The head emits neither. In both cases the timestamp is null, the pending sets are empty, and unwatching clears the indexes.

The paired run adds `fresh.js`, read and deleted in the same directory at the same time. Both revisions report its removal. Only the head omits `promoted.js` from the batch. The first scan had no previous record to remove, so the reused entry has no removal timestamp to check.

## Run on Linux

Verified with Node.js v22.16.0, Linux x86_64, rustc 1.102.0-nightly (8eb778d04), Cargo 1.102.0-nightly (ede6cefea) and the workspace lockfile. Each build uses a separate clean Rspack checkout and compiles only the watcher example and its dependencies. No JS binding or injected events are involved.

From this case directory, point the two variables at the corresponding worktrees.

```sh
BASE=/path/to/973cee696b0771363ec8c23fdb439eab9a5b17fb
HEAD=/path/to/afe2ed4c041d1244bf312f2a551c4ca40a3ed136
bash build.sh "$BASE" "$HEAD"
node verify.mjs "$BASE" "$HEAD"
```

The verifier checks the observed difference on [PR #18043](https://github.com/web-infra-dev/rspack/pull/18043) against its merge base. Each mode ran three times with the same result.
