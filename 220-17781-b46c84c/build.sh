#!/usr/bin/env bash
set -euo pipefail
export CARGO_PROFILE_DEV_DEBUG=0
test "$(git -C "$1" rev-parse HEAD)" = 7201a4f91a6a38e9d8b4e75e3ea5a920e19488f5
test "$(git -C "$2" rev-parse HEAD)" = b46c84c86bb7dd5fb993534d62386a4db227016e
for tree in "$1" "$2"; do
  (
    cd "$tree"
    git diff --quiet HEAD -- crates/rspack_watcher
    export CARGO_TARGET_DIR="$PWD/target"
    cargo build --locked -j 22 -p rspack_node -p rspack_watcher --features rspack_watcher/graph_engine
    cp target/debug/librspack_node.so target/debug/pr17781.node
  )
done
