#!/usr/bin/env bash
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
export CARGO_PROFILE_DEV_DEBUG=0
test "$(git -C "$1" rev-parse HEAD)" = 06ccaa9198c5279caff5c00cc4ec23f729399e41
test "$(git -C "$2" rev-parse HEAD)" = fefc43b495c2ebfa58769ef10c61b05c67785712
for tree in "$1" "$2"; do
  (
    cd "$tree"
    git diff --quiet HEAD -- crates/rspack_watcher
    mkdir -p crates/rspack_watcher/examples
    cp "$here/probe.rs" crates/rspack_watcher/examples/pr17781.rs
    export CARGO_TARGET_DIR="$PWD/target"
    cargo build --locked -j 10 -p rspack_watcher --features graph_engine --example pr17781
  )
done
