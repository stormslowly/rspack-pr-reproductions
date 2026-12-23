#!/usr/bin/env bash
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
test "$(git -C "$1" rev-parse HEAD)" = 3652b099e9fbd68bea7f7a306fa1b9e3b0ddc7f8
test "$(git -C "$2" rev-parse HEAD)" = 2b38b57908abce20e82bfa37fb098fedff00991a
for tree in "$1" "$2"; do
  (
    cd "$tree"
    git diff --quiet HEAD -- crates/rspack_watcher
    mkdir -p crates/rspack_watcher/examples
    test ! -e crates/rspack_watcher/examples/rename_case17966.rs || cmp "$here/probe.rs" crates/rspack_watcher/examples/rename_case17966.rs
    cp "$here/probe.rs" crates/rspack_watcher/examples/rename_case17966.rs
    export CARGO_TARGET_DIR="$PWD/target/fold17966" CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0
    cargo build --locked -p rspack_watcher --example rename_case17966
    cp "$CARGO_TARGET_DIR/debug/examples/rename_case17966" "$PWD/rename_case17966"
  )
done
