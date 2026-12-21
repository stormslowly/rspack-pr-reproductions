#!/usr/bin/env bash
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
test "$(git -C "$1" rev-parse HEAD)" = 777d5827a57f86564e5c27338262195f7942f35a
test "$(git -C "$2" rev-parse HEAD)" = 09b93949e25e1ff614d7dbd38556c5f624ab5350
for tree in "$1" "$2"; do
  (
    cd "$tree"
    git diff --quiet HEAD -- crates/rspack_watcher
    mkdir -p crates/rspack_watcher/examples
    cp "$here/probe.rs" crates/rspack_watcher/examples/moved17782.rs
    export CARGO_TARGET_DIR="${CARGO_TARGET_DIR:-$PWD/target}/isolated-$(git rev-parse HEAD | cut -c1-7)"
    cargo build --locked -j 10 -p rspack_watcher --example moved17782
    cp "$CARGO_TARGET_DIR/debug/examples/moved17782" "$PWD/moved17782"
  )
done
