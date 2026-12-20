#!/usr/bin/env bash
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
test "$(git -C "$1" rev-parse HEAD)" = f22d76bc30d0fb581b049da721f0b3a0b5df168b
test "$(git -C "$2" rev-parse HEAD)" = 1bf3645a344424aa979af572fd51ef5d644c1ce9
for tree in "$1" "$2"; do
  (
    cd "$tree"
    git diff --quiet HEAD -- crates/rspack_watcher
    mkdir -p crates/rspack_watcher/examples
    cp "$here/probe.rs" crates/rspack_watcher/examples/pr17782.rs
    export CARGO_TARGET_DIR="${CARGO_TARGET_DIR:-$PWD/target}"
    cargo build --locked -j 10 -p rspack_watcher --example pr17782
    cp "$CARGO_TARGET_DIR/debug/examples/pr17782" "$PWD/pr17782"
  )
done
