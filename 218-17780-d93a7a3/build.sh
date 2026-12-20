#!/usr/bin/env bash
set -euo pipefail
case_dir=$(cd "$(dirname "$0")" && pwd)
export CARGO_PROFILE_DEV_DEBUG=0
for side in base head; do
  if [[ $side = base ]]; then
    tree=$1
    sha=7a4e825ce4524188e8154a7ff84482a0d9eaba90
  else
    tree=$2
    sha=d93a7a3705d3f638ed6c3099f8bcb4eb6273b7ff
  fi
  (
    cd "$tree"
    test "$(git rev-parse HEAD)" = "$sha"
    git diff --quiet HEAD -- crates/rspack_watcher
    examples=crates/rspack_watcher/examples
    mkdir -p "$examples"
    cp "$case_dir/probe.rs" "$examples/routing_$side.rs"
    args=()
    if [[ $side = head ]]; then
      cp "$case_dir/graph_driver.rs" "$examples/routing_driver.inc"
      args=(--cfg review_head)
    fi
    export CARGO_TARGET_DIR="$PWD/target"
    cargo rustc --locked -j 10 -p rspack_watcher --features graph_engine,testing \
      --example "routing_$side" -- --check-cfg 'cfg(review_head)' "${args[@]}"
  )
done
