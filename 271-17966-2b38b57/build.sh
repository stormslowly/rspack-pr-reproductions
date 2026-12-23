#!/usr/bin/env bash
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
test "$(git -C "$1" rev-parse HEAD)" = 3652b099e9fbd68bea7f7a306fa1b9e3b0ddc7f8
test "$(git -C "$2" rev-parse HEAD)" = 2b38b57908abce20e82bfa37fb098fedff00991a
for tree in "$1" "$2"; do
  (
    cd "$tree"
    git diff --quiet HEAD -- crates/rspack_watcher
    dest=crates/rspack_watcher/examples/narrow17966.rs
    mkdir -p "$(dirname "$dest")"
    test ! -e "$dest" || cmp "$here/probe.rs" "$dest"
    cp "$here/probe.rs" "$dest"
    fold=crates/rspack_watcher/examples/fold17966.rs
    original="$here/../270-17966-b313158/probe.rs"
    test ! -e "$fold" || cmp "$original" "$fold"
    cp "$original" "$fold"
    export CARGO_TARGET_DIR="$PWD/target/fold17966" CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0
    # Use the same log crate as notify to hold its thread in a real callback.
    manifest=crates/rspack_watcher/Cargo.toml
    git diff --quiet HEAD -- Cargo.lock
    save=$(mktemp -d)
    cp "$manifest" Cargo.lock "$save/"
    trap 'cp "$save/Cargo.toml" "$manifest"; cp "$save/Cargo.lock" Cargo.lock' EXIT
    printf '\n[dev-dependencies.log]\nversion = "=0.4.30"\n' >> "$manifest"
    cargo build -p rspack_watcher --example narrow17966 --example fold17966
  )
done
