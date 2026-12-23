#!/usr/bin/env bash
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
test "$(git -C "$1" rev-parse HEAD)" = fd5ac631f31f88e38b796dbb0793f3394d55f323
test "$(git -C "$2" rev-parse HEAD)" = 6999de4c657872ff3368e75525d5efe988098943
for tree in "$1" "$2"; do
  (
    cd "$tree"
    git diff --quiet HEAD -- crates/rspack_watcher
    mkdir -p crates/rspack_watcher/examples
    test ! -e crates/rspack_watcher/examples/poll17965_fast.rs || cmp "$here/probe.rs" crates/rspack_watcher/examples/poll17965_fast.rs
    cp "$here/probe.rs" crates/rspack_watcher/examples/poll17965_fast.rs
    export CARGO_TARGET_DIR="$PWD/target/poll17965" CARGO_INCREMENTAL=0
    cargo build --locked -p rspack_watcher --example poll17965_fast
    cp "$CARGO_TARGET_DIR/debug/examples/poll17965_fast" "$PWD/poll17965_fast"
  )
done
