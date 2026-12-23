set -eu
case_dir=$(pwd)
build() {
  tree=$1
  rev=$2
  target=$3
  (
    cd "$tree"
    test "$(git rev-parse HEAD)" = "$rev"
    mkdir -p crates/rspack_watcher_testing/examples
    cp "$case_dir/hierarchy.rs" crates/rspack_watcher_testing/examples/hierarchy.rs
    CARGO_PROFILE_DEV_DEBUG=0 CARGO_TARGET_DIR="$target" cargo build --quiet --locked -j 12 -p rspack_watcher_testing --example hierarchy
  )
}
build "$1" 1c850d5af338b963cb3a8fcec53093f207f4920d "$3/base" &
pid=$!
build "$2" 0d6ee8537d525c4d6cac6aed07682707a3170857 "$3/head"
wait "$pid"
