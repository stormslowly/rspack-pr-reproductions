#!/usr/bin/env bash
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
test "$(git -C "$1" rev-parse HEAD)" = 777d5827a57f86564e5c27338262195f7942f35a
test "$(git -C "$2" rev-parse HEAD)" = 52ea611a5afd25884a0952aa765b9742f71f3eeb
for tree in "$1" "$2"; do
  (
    cd "$tree"
    git diff --quiet HEAD -- crates/rspack_watcher
    mkdir -p crates/rspack_watcher/examples
    cp "$here/probe.rs" crates/rspack_watcher/examples/pr17782check.rs
    export CARGO_TARGET_DIR="${CARGO_TARGET_DIR:-$PWD/target}"
    cargo build --locked -j 10 -p rspack_watcher --example pr17782check
    cp "$CARGO_TARGET_DIR/debug/examples/pr17782check" "$PWD/pr17782check"
  )
done
