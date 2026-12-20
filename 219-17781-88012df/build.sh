#!/usr/bin/env bash
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
export CARGO_PROFILE_DEV_DEBUG=0
test "$(git -C "$1" rev-parse HEAD)" = 7201a4f91a6a38e9d8b4e75e3ea5a920e19488f5
test "$(git -C "$2" rev-parse HEAD)" = 88012df5b00364de41d727602d2eed59e789bfad
for tree in "$1" "$2"; do
  (
    cd "$tree"
    git diff --quiet HEAD -- crates/rspack_watcher
    mkdir -p crates/rspack_watcher/examples
    cp "$here/probe.rs" crates/rspack_watcher/examples/pr17781.rs
    export CARGO_TARGET_DIR="$PWD/target"
    cargo build --locked -j 22 -p rspack_node -p rspack_watcher --features rspack_watcher/graph_engine
    cp target/debug/librspack_node.so target/debug/pr17781.node
    cargo build --locked -j 10 -p rspack_watcher --features graph_engine --example pr17781
  )
done
