use std::{
  env, fs,
  os::unix::fs::symlink,
  sync::{Arc, Mutex},
  time::{Duration, SystemTime},
};

use rspack_paths::{AssertUtf8, InternedPath, Utf8Path as Path};
use rspack_util::fx_hash::FxHashSet;
use rspack_watcher::{
  EventAggregateHandler, EventHandler, FsWatcher, FsWatcherIgnored, FsWatcherOptions,
  TimeInfoEntries,
};

#[derive(Clone, Default)]
struct TestEvents {
  changed: Arc<Mutex<Vec<String>>>,
  raw_changed: Arc<Mutex<Vec<String>>>,
}

impl TestEvents {
  fn clear(&self) {
    self.changed.lock().unwrap().clear();
    self.raw_changed.lock().unwrap().clear();
  }

  fn counts(&self) -> (usize, usize) {
    (
      self.changed.lock().unwrap().len(),
      self.raw_changed.lock().unwrap().len(),
    )
  }
}

impl EventAggregateHandler for TestEvents {
  fn on_event_handle(&self, changed: FxHashSet<String>, _deleted: FxHashSet<String>) {
    self.changed.lock().unwrap().extend(changed);
  }
}

impl EventHandler for TestEvents {
  fn on_change(&self, changed_file: String) -> rspack_error::Result<()> {
    self.raw_changed.lock().unwrap().push(changed_file);
    Ok(())
  }
}

fn empty_paths() -> std::vec::IntoIter<InternedPath> {
  Vec::new().into_iter()
}

fn has_entry(entries: &TimeInfoEntries, path: &Path) -> bool {
  entries.iter().any(|(name, _)| Path::new(name) == path)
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

async fn watch_dirs(watcher: &FsWatcher, events: &TestEvents, add: Vec<InternedPath>) {
  watcher
    .watch(
      (empty_paths(), empty_paths()),
      (add.into_iter(), empty_paths()),
      (empty_paths(), empty_paths()),
      SystemTime::now(),
      Box::new(events.clone()),
      Box::new(events.clone()),
    )
    .await;
}

async fn run_runtime_child(use_symlink: bool) {
  let temp = tempfile::tempdir().unwrap();
  let root = temp.path().canonicalize().unwrap().assert_utf8();
  let shared = root.join("shared");
  let parent = root.join("parent");
  fs::create_dir(&shared).unwrap();
  fs::create_dir(&parent).unwrap();
  write_past(&shared.join("mod.js"), "v0", 60);
  symlink(&shared, parent.join("link")).unwrap();

  let events = TestEvents::default();
  let watcher = FsWatcher::new(
    FsWatcherOptions {
      follow_symlinks: true,
      aggregate_timeout: Some(50),
      ..Default::default()
    },
    FsWatcherIgnored::None,
  );
  watch_dirs(&watcher, &events, vec![InternedPath::from(&parent)]).await;
  tokio::time::sleep(Duration::from_millis(150)).await;

  let child_b = parent.join("b");
  fs::create_dir(&child_b).unwrap();
  if use_symlink {
    symlink(&shared, child_b.join("link")).unwrap();
  } else {
    let sub = child_b.join("sub");
    fs::create_dir(&sub).unwrap();
    write_past(&sub.join("mod.js"), "v0", 60);
  }
  tokio::time::sleep(Duration::from_millis(300)).await;
  watcher.take_aggregated();
  events.clear();

  watch_dirs(&watcher, &events, vec![InternedPath::from(&child_b)]).await;
  tokio::time::sleep(Duration::from_millis(300)).await;
  let (agg, raw) = events.counts();
  let has_parent = events
    .changed
    .lock()
    .unwrap()
    .iter()
    .any(|p| Path::new(p) == parent);
  let has_link_mod = events
    .raw_changed
    .lock()
    .unwrap()
    .iter()
    .any(|p| Path::new(p) == child_b.join("link/mod.js"));
  println!("agg={agg} raw={raw} parent={has_parent} mod={has_link_mod}");
  watcher.close().await.unwrap();
}

async fn run_settled_edit() {
  let temp = tempfile::tempdir().unwrap();
  let root = temp.path().canonicalize().unwrap().assert_utf8();
  let shared = root.join("shared");
  let parent = root.join("parent");
  let a = parent.join("a");
  let b = parent.join("b");
  fs::create_dir(&shared).unwrap();
  fs::create_dir_all(&a).unwrap();
  fs::create_dir_all(&b).unwrap();
  let mod_js = shared.join("mod.js");
  write_past(&mod_js, "v0", 60);
  let link_a = a.join("link");
  let link_b = b.join("link");
  symlink(&shared, &link_a).unwrap();
  symlink(&shared, &link_b).unwrap();

  let events = TestEvents::default();
  let watcher = FsWatcher::new(
    FsWatcherOptions {
      follow_symlinks: true,
      aggregate_timeout: Some(50),
      ..Default::default()
    },
    FsWatcherIgnored::None,
  );
  watch_dirs(&watcher, &events, vec![InternedPath::from(&parent)]).await;
  tokio::time::sleep(Duration::from_millis(150)).await;
  let (_, dirs) = watcher.collect_time_info_entries();
  let waiter_dir = if has_entry(&dirs, &link_a) { &b } else { &a };

  fs::write(&mod_js, "v1").unwrap();
  tokio::time::sleep(Duration::from_millis(250)).await;
  tokio::time::sleep(Duration::from_millis(1500)).await;
  watcher.take_aggregated();
  events.clear();

  watch_dirs(&watcher, &events, vec![InternedPath::from(waiter_dir)]).await;
  tokio::time::sleep(Duration::from_millis(300)).await;
  let (agg, raw) = events.counts();
  let has_parent = events
    .changed
    .lock()
    .unwrap()
    .iter()
    .any(|p| Path::new(p) == parent);
  let has_link_mod = events
    .raw_changed
    .lock()
    .unwrap()
    .iter()
    .any(|p| Path::new(p) == waiter_dir.join("link/mod.js"));
  println!("agg={agg} raw={raw} parent={has_parent} mod={has_link_mod}");
  watcher.close().await.unwrap();
}

#[tokio::main(flavor = "current_thread")]
async fn main() {
  match env::args().nth(1).as_deref() {
    Some("control") => run_runtime_child(false).await,
    Some("runtime_child") => run_runtime_child(true).await,
    Some("settled_edit") => run_settled_edit().await,
    other => panic!("unexpected mode: {other:?}"),
  }
}
