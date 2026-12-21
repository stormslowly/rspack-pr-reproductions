#!/usr/bin/env bash
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
test "$(git -C "$1" rev-parse HEAD)" = 777d5827a57f86564e5c27338262195f7942f35a
test "$(git -C "$2" rev-parse HEAD)" = b83c74aecf11cfbccb5dc68a6bb7adf3ffb3cddb
for tree in "$1" "$2"; do
  (
    cd "$tree"
    git diff --quiet HEAD -- crates/rspack_watcher
    mkdir -p crates/rspack_watcher/examples
    cp "$here/probe.rs" crates/rspack_watcher/examples/tree17782.rs
    export CARGO_TARGET_DIR="${CARGO_TARGET_DIR:-$PWD/target}/isolated-$(git rev-parse HEAD | cut -c1-7)"
    cargo build --locked -j 10 -p rspack_watcher --example tree17782
    cp "$CARGO_TARGET_DIR/debug/examples/tree17782" "$PWD/tree17782"
  )
done
