# A delayed initial scan reports an unchanged file after overlapping missing and file subscriptions

A sibling's asynchronous ignore predicate holds the initial directory scan open. The probe places the file mtime between the first missing registration's start time and the next build's start time. This represents a generated file that the next build already read. The two timestamps are spaced 60 seconds apart to avoid filesystem precision effects.

The direct run moves the path from missing to files. The overlap run adds files while retaining missing and then drops missing in the third registration. Both runs wait for a separate missing marker from the third registration and check the remaining index count before releasing the scan.

## Expected and observed

Only the newer file registration survives. The initial scan should stay silent until an actual edit. The merge base stays silent in both runs. The head stays silent on the direct transition. With overlap it sends a raw change for `theme.js` and an aggregated batch containing one changed file before any edit. The shared subscription retains the earlier missing registration's start time.

After the scan, both revisions export a file timestamp, deliver a real edit in one aggregate batch and reclaim the indexes after unwatching. The verifier allows multiple raw notifications for that real write.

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
