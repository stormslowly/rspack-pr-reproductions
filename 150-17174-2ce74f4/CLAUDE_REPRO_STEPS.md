# A single symlink below 64 nested directories fails to resolve and caches the raw input

`LinkResolver` resolves a path by recursively calling `resolve(&parent_path)` and inserting every uncached directory frame into `self.visiting`, while `resolve()` cuts recursion when `self.visiting.len() >= MAX_SYMLINK_DEPTH` (`64`). On a loop-free tree with one directory symlink (`<root>/link -> <root>/real`) and 64 nested subdirectories below it (`<root>/link/d01/.../d64/file.js`), `visiting` reaches 64 entries before recursion climbs to `<root>/link`. `LinkResolver` truncates the resolution, returns the unresolved logical path without the `link` hop, and caches that wrong result at the outermost frame.

`LinkResolver` is introduced by PR #17174 (absent on merge base `d43a51cbc0ceb2b76012738a35ec4c8f10aefb14`), so the working controls are the shallower 50-directory path under the same symlink, `std::fs::canonicalize`, and Watchpack's `LinkResolver`.

## Run

Use Git, Node.js, rustup, and Cargo on Linux. From a clone of `web-infra-dev/rspack`, prepare the PR head worktree:

```sh
git fetch origin refs/pull/17174/head
git worktree add --detach ../rspack-17174-head 2ce74f4e4ee07e21387e366fe161aaef703c2bcd
```

From this case directory, pass the absolute path to the PR head worktree:

```sh
node verify.mjs /path/to/rspack-17174-head
```

Verified on Linux x86_64 (`5.15.120.bsk.3-amd64`) with Node `v22.16.0` and `rustc 1.102.0-nightly (8eb778d04 2026-11-12)`.

| Input (`link -> real`, 0 loops) | Expected (`canonicalize` / Watchpack) | Observed on PR head `2ce74f4` |
| --- | --- | --- |
| `<root>/link/d01/.../d50/file.js` (depth 50) | `[<root>/real/d01/.../d50/file.js, <root>/link]` | `[<root>/real/d01/.../d50/file.js, <root>/link]` |
| `<root>/link/d01/.../d64/file.js` (depth 64, 1st call) | `[<root>/real/d01/.../d64/file.js, <root>/link]` | `[<root>/link/d01/.../d64/file.js]` |
| `<root>/link/d01/.../d64/file.js` (depth 64, 2nd cached call) | `[<root>/real/d01/.../d64/file.js, <root>/link]` | `[<root>/link/d01/.../d64/file.js]` |
