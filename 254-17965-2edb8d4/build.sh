#!/usr/bin/env bash
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
test "$(git -C "$1" rev-parse HEAD)" = eafec1b309dbfa8def4b73d5b7b0b8c669dd7c4c
test "$(git -C "$2" rev-parse HEAD)" = 2edb8d4a478ae1d531c3995f15b927a6e26ea6d2
for tree in "$1" "$2"; do
  (
    cd "$tree"
    git diff --quiet HEAD -- crates/rspack_watcher
    mkdir -p crates/rspack_watcher/examples
    test ! -e crates/rspack_watcher/examples/poll17965_scale.rs || cmp "$here/probe.rs" crates/rspack_watcher/examples/poll17965_scale.rs
    cp "$here/probe.rs" crates/rspack_watcher/examples/poll17965_scale.rs
    export CARGO_TARGET_DIR="$PWD/target/poll17965" CARGO_INCREMENTAL=0
    cargo build --config profile.dev.package.rspack_watcher.opt-level=3 --locked -p rspack_watcher --example poll17965_scale
    cp "$CARGO_TARGET_DIR/debug/examples/poll17965_scale" "$PWD/poll17965_scale"
  )
done
