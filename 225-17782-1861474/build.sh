#!/usr/bin/env bash
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
test "$(git -C "$1" rev-parse HEAD)" = 777d5827a57f86564e5c27338262195f7942f35a
test "$(git -C "$2" rev-parse HEAD)" = 1861474bd83c457b2878e74a97dd0a54042b57ad
for tree in "$1" "$2"; do
  (
    cd "$tree"
    git diff --quiet HEAD -- crates/rspack_watcher
    mkdir -p crates/rspack_watcher/examples
    cp "$here/probe.rs" crates/rspack_watcher/examples/order17782.rs
    export CARGO_TARGET_DIR="${CARGO_TARGET_DIR:-$PWD/target}/isolated-$(git rev-parse HEAD | cut -c1-7)"
    cargo build --locked -j 10 -p rspack_watcher --example order17782
    cp "$CARGO_TARGET_DIR/debug/examples/order17782" "$PWD/order17782"
  )
done
