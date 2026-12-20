#!/usr/bin/env bash
set -euo pipefail
case_dir=$(cd "$(dirname "$0")" && pwd)
export CARGO_PROFILE_DEV_DEBUG=0
for side in base head; do
  if [[ $side = base ]]; then
    tree=$1
    sha=6f1deca0dae8b00c3ed324e16556bd8faf8ac445
  else
    tree=$2
    sha=c675c137d8a54d9fa3efaef14108b5b662feef52
  fi
  (
    cd "$tree"
    test "$(git rev-parse HEAD)" = "$sha"
    git diff --quiet HEAD -- crates/rspack_watcher
    examples=crates/rspack_watcher/examples
    mkdir -p "$examples"
    cp "$case_dir/probe.rs" "$examples/batch_$side.rs"
    args=()
    if [[ $side = head ]]; then
      cp "$case_dir/graph_driver.rs" "$examples/graph_driver.inc"
      args=(--cfg review_head)
    fi
    export CARGO_TARGET_DIR="$PWD/target"
    cargo rustc --locked -j 10 -p rspack_watcher --features graph_engine,testing \
      --example "batch_$side" -- --check-cfg 'cfg(review_head)' "${args[@]}"
  )
done
