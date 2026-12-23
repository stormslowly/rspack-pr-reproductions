use std::fs;

use rspack_paths::{AssertUtf8, InternedPath};
use rspack_watcher::testing::NativeReducePlanProbe;

fn run_case(label: &str, count: usize, limit: usize, also_acquire_parents: bool) {
  let temp = tempfile::tempdir().unwrap();
  let root = temp.path().canonicalize().unwrap().assert_utf8();
  let root_parent = root.parent().unwrap().to_path_buf();
  let mut probe = NativeReducePlanProbe::new(limit);
  let mut parents = Vec::new();
  let mut child_handles = Vec::new();
  for i in 0..count {
    let parent = root.join(format!("p{i:02}"));
    let child = parent.join("child");
    fs::create_dir_all(&child).unwrap();
    if also_acquire_parents {
      probe.acquire(&InternedPath::from(&parent));
    }
    child_handles.push(probe.acquire(&InternedPath::from(&child)));
    parents.push(InternedPath::from(&parent));
  }
  probe.flush_plan().expect("flush_plan");
  let watched = probe.watched_paths();
  let watched_root = watched.contains(&InternedPath::from(&root));
  let watched_root_parent = watched.contains(&InternedPath::from(&root_parent));
  let watched_parents = parents.iter().filter(|p| watched.contains(p)).count();
  let recursive_covered = child_handles
    .iter()
    .filter(|&&h| probe.is_covered_by_recursive(h))
    .count();
  println!(
    "{label}: watched_count={} watched_root={watched_root} watched_root_parent={watched_root_parent} watched_parents={watched_parents} recursive_covered={recursive_covered}",
    watched.len()
  );
  probe.close();
}

fn main() {
  // Working control on head: parent dirs acquired directly (non-empty values in reduce_plan),
  // so reduce_plan folds 6 pairs `p_i + p_i/child -> p_i (Recursive)` (18 + NonRecursive `root` = 19)
  // without promoting `root` to Recursive or watching `owner_path(root)`.
  run_case("control_limit20", 12, 20, true);
  // Failing case on head: only child dirs acquired; macos.rs inserts `p_i` as auxiliary
  // parent_watches with empty `Vec::new()`, which `reduce_plan` skips from `candidates`
  // (`children.len() == 1 && values.is_empty()`), over-merging the entire `root` into Recursive
  // and watching `owner_path(root)` as well.
  run_case("bug_limit20", 12, 20, false);
}
