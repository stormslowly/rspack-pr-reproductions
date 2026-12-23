#!/usr/bin/env bash
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
test "$(git -C "$1" rev-parse HEAD)" = fd5ac631f31f88e38b796dbb0793f3394d55f323
test "$(git -C "$2" rev-parse HEAD)" = fefe672c7c27f83cacd9d404fd3a744a03f2f931
for tree in "$1" "$2"; do
  (
    cd "$tree"
    git diff --quiet HEAD -- crates/rspack_watcher
    mkdir -p crates/rspack_watcher/examples
    test ! -e crates/rspack_watcher/examples/poll17965_unknown.rs || cmp "$here/probe.rs" crates/rspack_watcher/examples/poll17965_unknown.rs
    cp "$here/probe.rs" crates/rspack_watcher/examples/poll17965_unknown.rs
    export CARGO_TARGET_DIR="$PWD/target/poll17965" CARGO_INCREMENTAL=0
    cargo build --locked -p rspack_watcher --example poll17965_unknown
    cp "$CARGO_TARGET_DIR/debug/examples/poll17965_unknown" "$PWD/poll17965_unknown"
  )
done
