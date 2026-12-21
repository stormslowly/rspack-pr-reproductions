#!/usr/bin/env bash
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
test "$(git -C "$1" rev-parse HEAD)" = 777d5827a57f86564e5c27338262195f7942f35a
test "$(git -C "$2" rev-parse HEAD)" = 41bcbb03387099eba2b3f1e862164a5ef1c2c544
for tree in "$1" "$2"; do
  (
    cd "$tree"
    git diff --quiet HEAD -- crates/rspack_watcher
    mkdir -p crates/rspack_watcher/examples
    cp "$here/probe.rs" crates/rspack_watcher/examples/replace17782.rs
    export CARGO_TARGET_DIR="${CARGO_TARGET_DIR:-$PWD/target}"
    cargo build --locked -j 10 -p rspack_watcher --example replace17782
    cp "$CARGO_TARGET_DIR/debug/examples/replace17782" "$PWD/replace17782"
  )
done
