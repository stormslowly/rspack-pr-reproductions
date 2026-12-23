#!/usr/bin/env bash
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
test "$(git -C "$1" rev-parse HEAD)" = 973cee696b0771363ec8c23fdb439eab9a5b17fb
test "$(git -C "$2" rev-parse HEAD)" = afe2ed4c041d1244bf312f2a551c4ca40a3ed136
for tree in "$1" "$2"; do
  (
    cd "$tree"
    git diff --quiet HEAD -- crates/rspack_watcher
    dest=crates/rspack_watcher/examples/promote18043.rs
    mkdir -p "$(dirname "$dest")"
    if test -e "$dest"; then cmp "$here/probe.rs" "$dest"; else cp "$here/probe.rs" "$dest"; fi
    export CARGO_PROFILE_DEV_DEBUG=0 CARGO_INCREMENTAL=0 CARGO_TARGET_DIR="$PWD/target"
    cargo build --locked -p rspack_watcher --example promote18043
  )
done
