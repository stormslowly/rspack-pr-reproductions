#!/usr/bin/env bash
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
test "$(git -C "$1" rev-parse HEAD)" = 25f51e9bca4367310af6d1bc9dac44d74dac2546
(
  cd "$1"
  git diff --quiet HEAD -- crates/rspack_watcher
  mkdir -p crates/rspack_watcher/examples
  test ! -e crates/rspack_watcher/examples/repro17966_empty_parent_fold.rs || cmp "$here/probe.rs" crates/rspack_watcher/examples/repro17966_empty_parent_fold.rs
  cp "$here/probe.rs" crates/rspack_watcher/examples/repro17966_empty_parent_fold.rs
  export CARGO_TARGET_DIR="${CARGO_TARGET_DIR:-$PWD/target/repro17966}" CARGO_INCREMENTAL=0
  cargo build --locked -p rspack_watcher --features testing --example repro17966_empty_parent_fold
  cp "$CARGO_TARGET_DIR/debug/examples/repro17966_empty_parent_fold" "$PWD/repro17966_empty_parent_fold"
)
