use std::{fs, time::{Instant, SystemTime}};
use rspack_paths::{AssertUtf8, InternedPath};
use rspack_util::fx_hash::FxHashSet;
use rspack_watcher::{EventAggregateHandler, EventHandler, FsWatcher, FsWatcherOptions};

struct Handler;
impl EventHandler for Handler {}
impl EventAggregateHandler for Handler {
  fn on_event_handle(&self, _: FxHashSet<String>, _: FxHashSet<String>) {}
}

#[tokio::test]
async fn register_context() {
  for count in [8000, 32000] {
    let temp = tempfile::tempdir().unwrap();
    let root = temp.path().canonicalize().unwrap().assert_utf8();
    for index in 0..count {
      fs::create_dir(root.join(index.to_string())).unwrap();
    }
    let watcher = FsWatcher::new(FsWatcherOptions::default(), Default::default());
    let empty = std::iter::empty;
    let start = Instant::now();
    watcher.watch(
      (empty(), empty()),
      (std::iter::once(InternedPath::from(root)), empty()),
      (empty(), empty()),
      SystemTime::now(),
      Box::new(Handler),
      Box::new(Handler),
    ).await;
    println!("directories={count} milliseconds={}", start.elapsed().as_millis());
    watcher.close().await.unwrap();
  }
}
