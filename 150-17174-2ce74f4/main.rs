use std::fs;
#[cfg(unix)]
use std::os::unix::fs::symlink;

use rspack_paths::{AssertUtf8, InternedPath};
use rspack_watcher::testing::LinkResolver;

#[cfg(not(unix))]
fn main() {
  panic!("Unix symlinks are required for this reproduction");
}

#[cfg(unix)]
fn main() {
  let temp = tempfile::tempdir().expect("create tempdir");
  let root = temp
    .path()
    .canonicalize()
    .expect("canonicalize tempdir")
    .assert_utf8();

  let real_dir = root.join("real");
  let link_dir = root.join("link");

  let mut cur_real = real_dir.clone();
  let mut cur_link = link_dir.clone();
  for i in 1..=64 {
    let seg = format!("d{i:02}");
    cur_real = cur_real.join(&seg);
    cur_link = cur_link.join(&seg);
    if i == 50 {
      fs::create_dir_all(&cur_real).expect("create depth-50 dir");
      fs::write(cur_real.join("file.js"), "export default 50;\n").expect("write depth-50 file");
    }
  }
  fs::create_dir_all(&cur_real).expect("create depth-64 dir");
  fs::write(cur_real.join("file.js"), "export default 64;\n").expect("write depth-64 file");

  symlink(&real_dir, &link_dir).expect("create single directory symlink");

  let mut shallow_real = real_dir.clone();
  let mut shallow_link = link_dir.clone();
  for i in 1..=50 {
    let seg = format!("d{i:02}");
    shallow_real = shallow_real.join(&seg);
    shallow_link = shallow_link.join(&seg);
  }
  let shallow_real_file = shallow_real.join("file.js");
  let shallow_link_file = shallow_link.join("file.js");

  let deep_real_file = cur_real.join("file.js");
  let deep_link_file = cur_link.join("file.js");

  let os_shallow = shallow_link_file
    .as_std_path()
    .canonicalize()
    .expect("canonicalize depth-50")
    .assert_utf8();
  assert_eq!(os_shallow, shallow_real_file);

  let control = LinkResolver::default().resolve(&InternedPath::from(shallow_link_file.clone()));
  assert_eq!(control[0], InternedPath::from(shallow_real_file.clone()));
  assert_eq!(&control[1..], &[InternedPath::from(link_dir.clone())]);

  let os_deep = deep_link_file
    .as_std_path()
    .canonicalize()
    .expect("canonicalize depth-64")
    .assert_utf8();
  assert_eq!(os_deep, deep_real_file);

  let mut resolver = LinkResolver::default();
  let deep_input = InternedPath::from(deep_link_file.clone());
  let first = resolver.resolve(&deep_input);
  let second = resolver.resolve(&deep_input);

  assert_eq!(first.as_ref(), std::slice::from_ref(&deep_input));
  assert_eq!(second.as_ref(), std::slice::from_ref(&deep_input));

  println!("control (depth 50, 1 symlink): resolved_target_matches_real=true, hops=1 (link)");
  println!("trigger (depth 64, 1 symlink, 0 loops): canonicalize_matches_real=true");
  println!(
    "trigger LinkResolver 1st call: len={}, target_resolved={}, has_link_hop={}",
    first.len(),
    first[0] == InternedPath::from(deep_real_file.clone()),
    first.contains(&InternedPath::from(link_dir.clone()))
  );
  println!(
    "trigger LinkResolver 2nd call (cached): len={}, target_resolved={}, has_link_hop={}",
    second.len(),
    second[0] == InternedPath::from(deep_real_file),
    second.contains(&InternedPath::from(link_dir))
  );
}
