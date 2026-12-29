# ARMv7 Linux can no longer compile rspack_watcher

[Rspack PR #18537](https://github.com/web-infra-dev/rspack/pull/18537) adds a Linux timer conversion that requires an infallible conversion from u32 to C long. The ARMv7 GNU/Linux target listed in crates/node_binding/package.json uses a 32-bit signed long.

## Reproduce

Use two clean Rspack worktrees on Linux x86_64, Node.js 22.16.0 and rustc 1.102.0-nightly (8eb778d04, nightly-2026-11-13) with rust-src. The script builds the standard library from source for the target. It needs no ARM hardware or linker.

- BASE is the merge base at `0fc2ea2bce167f962a61ba6a9d9910e84565f569`.
- HEAD is the reviewed revision at `c57c8c3f579912d5314bb54009450949d83dd5a7`.

From this directory, pass the two worktree paths.

```sh
node verify.mjs "$BASE" "$HEAD"
```

The verifier runs this command against each checkout with its own Cargo.lock.

```sh
cargo check --locked -q -Zbuild-std=std,panic_abort --target armv7-unknown-linux-gnueabihf -p rspack_watcher
```

## Expected and observed

Both revisions should type-check. The merge base exits 0. The reviewed revision exits 101 with E0277 at crates/rspack_watcher/src/timer/linux.rs:96. The expression `libc::c_long::from(duration.subsec_nanos())` requires `i32: From<u32>`, which Rust does not implement. This checks the watcher crate only.
