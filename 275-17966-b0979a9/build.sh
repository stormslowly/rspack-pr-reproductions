#!/usr/bin/env bash
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
test "$(git -C "$1" rev-parse HEAD)" = 3652b099e9fbd68bea7f7a306fa1b9e3b0ddc7f8
test "$(git -C "$2" rev-parse HEAD)" = b0979a9204a3e0fb4a88ec4017799e19693aa6ea
cc "$here/swap.c" -o "$2/target_swap17966"
for tree in "$1" "$2"; do
  (
    cd "$tree"
    git diff --quiet HEAD -- crates/rspack_watcher
    mkdir -p crates/rspack_watcher/examples
    test ! -e crates/rspack_watcher/examples/symlink_replace17966.rs || cmp "$here/probe.rs" crates/rspack_watcher/examples/symlink_replace17966.rs
    cp "$here/probe.rs" crates/rspack_watcher/examples/symlink_replace17966.rs
    export CARGO_TARGET_DIR="$PWD/target/fold17966" CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0
    cargo build --locked -p rspack_watcher --example symlink_replace17966
    cp "$CARGO_TARGET_DIR/debug/examples/symlink_replace17966" "$PWD/symlink_replace17966"
  )
done
