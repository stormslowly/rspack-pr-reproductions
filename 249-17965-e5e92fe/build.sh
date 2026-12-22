#!/usr/bin/env bash
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
test "$(git -C "$1" rev-parse HEAD)" = 8192bfbb6ff80599460a7b8fab261951f139fff9
test "$(git -C "$2" rev-parse HEAD)" = e5e92fe53d26ac7819bb1341e9408a07483af222
for tree in "$1" "$2"; do
  (
    cd "$tree"
    git diff --quiet HEAD -- crates/rspack_watcher
    mkdir -p crates/rspack_watcher/examples
    test ! -e crates/rspack_watcher/examples/poll17965_retained.rs || cmp "$here/probe.rs" crates/rspack_watcher/examples/poll17965_retained.rs
    cp "$here/probe.rs" crates/rspack_watcher/examples/poll17965_retained.rs
    export CARGO_TARGET_DIR="$PWD/target/poll17965" CARGO_INCREMENTAL=0
    cargo build --locked -p rspack_watcher --example poll17965_retained
    cp "$CARGO_TARGET_DIR/debug/examples/poll17965_retained" "$PWD/poll17965_retained"
  )
done
