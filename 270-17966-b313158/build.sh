#!/usr/bin/env bash
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
test "$(git -C "$1" rev-parse HEAD)" = 8192bfbb6ff80599460a7b8fab261951f139fff9
test "$(git -C "$2" rev-parse HEAD)" = b313158ba906194642be973c68398efc2e69a14e
for tree in "$1" "$2"; do
  (
    cd "$tree"
    git diff --quiet HEAD -- crates/rspack_watcher
    dest=crates/rspack_watcher/examples/fold17966.rs
    mkdir -p "$(dirname "$dest")"
    test ! -e "$dest" || cmp "$here/probe.rs" "$dest"
    cp "$here/probe.rs" "$dest"
    export CARGO_TARGET_DIR="$PWD/target/fold17966" CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0
    # Use the same log crate as notify to hold its thread in a real callback.
    manifest=crates/rspack_watcher/Cargo.toml
    git diff --quiet HEAD -- Cargo.lock
    save=$(mktemp -d)
    cp "$manifest" Cargo.lock "$save/"
    trap 'cp "$save/Cargo.toml" "$manifest"; cp "$save/Cargo.lock" Cargo.lock' EXIT
    printf '\n[dev-dependencies.log]\nversion = "=0.4.30"\n' >> "$manifest"
    cargo build -p rspack_watcher --example fold17966
  )
done
