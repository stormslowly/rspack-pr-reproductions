# Restoring a moved intermediate directory loses a pending file subscription

Subscribe to the missing file `generated/entry.js`. Create the parent, wait for its watch, move the empty directory outside the watched tree, wait for its kernel watch to disappear, and rename it back. The inode stays the same. Create the file after the directory is back. The fixture uses a single native watch registration. A write to a separate subscribed file checks that event delivery is still active.

## Run on Linux x86-64

Use Node.js 22 and the two GNU/Linux bindings. These commands download the verified artifacts from the case directory.

```sh
gh run download 49114718049 -R web-infra-dev/rspack -n bindings-x86_64-unknown-linux-gnu -D ../base
gh run download 49145642398 -R web-infra-dev/rspack -n bindings-x86_64-unknown-linux-gnu -D ../head
node verify.mjs
```

To test locally built binaries, run `node verify.mjs /absolute/base.node /absolute/head.node`.

## Results

On Linux 5.15.120 x86-64 with Node.js 22.16.0, the expected behavior is delivery of the target file's creation. The fixture checks the directory's inotify watch via `/proc/self/fdinfo` and waits three seconds for the aggregated callback.

| Version | Directory watched before file creation | Target reported | Independent edit reported |
| --- | --- | --- | --- |
| Base | Yes | Yes | Yes |
| PR | No | No | Yes |

The base is `1d8ceb9dff1fda8e7eb4e6dc3bfa82ce54c2460d`. The PR head is `40be3eea9c769082d6da8ecf223a6af1dd991708`. CI built merge commit `7e99b16bdeab5b822d6be88a2da78e05426489f0` with those two parents. Its tree matches the PR head.

The same verifier also passed with bindings built separately at the exact base and head commits on the same host, using the pinned Rust toolchain and separate Cargo target directories. Both used `CARGO_PROFILE_DEV_DEBUG=0 CARGO_INCREMENTAL=0 cargo build --locked -p rspack_node --jobs 16`.
