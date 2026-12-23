#!/usr/bin/env bash
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
test "$(git -C "$1" rev-parse HEAD)" = 8192bfbb6ff80599460a7b8fab261951f139fff9
test "$(git -C "$2" rev-parse HEAD)" = 25f51e9bca4367310af6d1bc9dac44d74dac2546
for tree in "$1" "$2"; do
  (
    cd "$tree"
    git diff --quiet HEAD -- crates/rspack_watcher
    mkdir -p crates/rspack_watcher/examples
    test ! -e crates/rspack_watcher/examples/repro17966_ancestor_rename.rs || cmp "$here/probe.rs" crates/rspack_watcher/examples/repro17966_ancestor_rename.rs
    cp "$here/probe.rs" crates/rspack_watcher/examples/repro17966_ancestor_rename.rs
    export CARGO_TARGET_DIR="${CARGO_TARGET_DIR:-$PWD/target/repro17966}" CARGO_INCREMENTAL=0
    cargo build --locked -p rspack_watcher --example repro17966_ancestor_rename
    cp "$CARGO_TARGET_DIR/debug/examples/repro17966_ancestor_rename" "$PWD/repro17966_ancestor_rename"
  )
done
