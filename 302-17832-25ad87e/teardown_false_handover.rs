use std::{
  env, fs,
  os::unix::fs::symlink,
  time::{Duration, SystemTime},
};

use rspack_paths::{AssertUtf8, InternedPath, Utf8Path as Path};
use rspack_util::fx_hash::FxHashSet;
use rspack_watcher::{
  EventAggregateHandler, EventHandler, FsWatcher, FsWatcherIgnored, FsWatcherOptions,
  TimeInfoEntries, TimeInfoEntry,
};

#[derive(Clone, Default)]
struct NoopEvents;
impl EventAggregateHandler for NoopEvents {
  fn on_event_handle(&self, _changed: FxHashSet<String>, _deleted: FxHashSet<String>) {}
}
impl EventHandler for NoopEvents {
  fn on_change(&self, _changed_file: String) -> rspack_error::Result<()> {
    Ok(())
  }
}

fn empty_paths() -> std::vec::IntoIter<InternedPath> {
  Vec::new().into_iter()
}

fn has_entry(entries: &TimeInfoEntries, path: &Path) -> bool {
  entries.iter().any(|(name, _)| Path::new(name) == path)
}

fn entry_kind(entries: &TimeInfoEntries, path: &Path) -> String {
  let kinds: Vec<_> = entries
    .iter()
    .filter(|(name, _)| Path::new(name) == path)
    .map(|(_, e)| match e {
      TimeInfoEntry::Entry { .. } => "Entry",
      TimeInfoEntry::ExistenceOnlyTimeEntry => "ExistenceOnly",
      TimeInfoEntry::OnlySafeTimeEntry { .. } => "OnlySafe",
      TimeInfoEntry::Null => "Null",
    })
    .collect();
  kinds.join(",")
}

fn write_past(path: &Path, content: &str, secs: u64) {
  fs::write(path, content).unwrap();
  let past = SystemTime::now() - Duration::from_secs(secs);
  fs::OpenOptions::new()
    .write(true)
    .open(path)
    .unwrap()
    .set_modified(past)
    .unwrap();
}

async fn run_case(mode: &str) {
  let temp = tempfile::tempdir().unwrap();
  let root = temp.path().canonicalize().unwrap().assert_utf8();
  let shared = root.join("shared");
  let parent = root.join("parent");
  let child = parent.join("child");
  fs::create_dir(&shared).unwrap();
  fs::create_dir_all(&child).unwrap();
  write_past(&shared.join("mod.js"), "v0", 60);
  write_past(&parent.join("keep.js"), "keep", 60);
  write_past(&child.join("keep.js"), "keep", 60);
  let p_link = parent.join("link");
  symlink(&shared, &p_link).unwrap();

  let watcher = FsWatcher::new(
    FsWatcherOptions {
      follow_symlinks: true,
      aggregate_timeout: Some(50),
      ..Default::default()
    },
    FsWatcherIgnored::None,
  );

  // Watch parent first so parent/link owns `shared` deterministically.
  watcher
    .watch(
      (empty_paths(), empty_paths()),
      (vec![InternedPath::from(&parent)].into_iter(), empty_paths()),
      (empty_paths(), empty_paths()),
      SystemTime::now(),
      Box::new(NoopEvents),
      Box::new(NoopEvents),
    )
    .await;
  tokio::time::sleep(Duration::from_millis(120)).await;

  let (waiter_link, pinned_file) = match mode {
    "sibling" => (parent.join("waiter"), parent.join("keep.js")),
    "child_keep" => (child.join("link"), child.join("keep.js")),
    "child_hop" => (child.join("link"), child.join("link/mod.js")),
    other => panic!("unexpected mode: {other}"),
  };
  symlink(&shared, &waiter_link).unwrap();
  tokio::time::sleep(Duration::from_millis(120)).await;

  watcher
    .watch(
      (vec![InternedPath::from(&pinned_file)].into_iter(), empty_paths()),
      (empty_paths(), empty_paths()),
      (empty_paths(), empty_paths()),
      SystemTime::now(),
      Box::new(NoopEvents),
      Box::new(NoopEvents),
    )
    .await;
  tokio::time::sleep(Duration::from_millis(80)).await;

  let (files_before, dirs_before) = watcher.collect_time_info_entries();
  let owner_active = has_entry(&dirs_before, &p_link);
  let waiter_active = has_entry(&dirs_before, &waiter_link);
  let before = entry_kind(&files_before, &waiter_link);

  // Unwatch parent while keeping the pinned file watched.
  watcher
    .watch(
      (empty_paths(), empty_paths()),
      (empty_paths(), vec![InternedPath::from(&parent)].into_iter()),
      (empty_paths(), empty_paths()),
      SystemTime::now(),
      Box::new(NoopEvents),
      Box::new(NoopEvents),
    )
    .await;
  tokio::time::sleep(Duration::from_millis(120)).await;

  let (files_after, _) = watcher.collect_time_info_entries();
  let after = entry_kind(&files_after, &waiter_link);
  println!("owner={owner_active} waiter_dir={waiter_active} before={before} after={after}");
  watcher.close().await.unwrap();
}

#[tokio::main(flavor = "current_thread")]
async fn main() {
  let mode = env::args().nth(1).expect("mode");
  run_case(&mode).await;
}
