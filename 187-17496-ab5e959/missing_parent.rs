use std::{
  fs,
  iter::empty,
  os::unix::fs::symlink,
  time::{Duration, UNIX_EPOCH},
};

use rspack_paths::{AssertUtf8, InternedPath};
use rspack_util::fx_hash::FxHashSet;
use rspack_watcher::{EventAggregateHandler, EventHandler, FsWatcher, FsWatcherOptions};
use tokio::{sync::mpsc, time::timeout};

type Batch = (FxHashSet<String>, FxHashSet<String>);
struct Events(mpsc::UnboundedSender<Batch>);

impl EventHandler for Events {}

impl EventAggregateHandler for Events {
  fn on_event_handle(&self, changed: FxHashSet<String>, removed: FxHashSet<String>) {
    self.0.send((changed, removed)).unwrap();
  }

  fn on_error(&self, err: rspack_error::Error) {
    panic!("watch failed: {err}");
  }
}

async fn received(rx: &mut mpsc::UnboundedReceiver<Batch>, file: &str, removed: bool) -> bool {
  let Ok(batch) = timeout(Duration::from_secs(2), rx.recv()).await else {
    return false;
  };
  let paths = FxHashSet::from_iter([file.to_string()]);
  let none = FxHashSet::default();
  assert_eq!(
    batch.unwrap(),
    if removed {
      (none, paths)
    } else {
      (paths, none)
    }
  );
  true
}

#[tokio::main(flavor = "current_thread")]
async fn main() {
  let tmp = tempfile::tempdir().unwrap();
  let root = tmp.path().canonicalize().unwrap().assert_utf8();
  for dir in ["A", "B"] {
    fs::create_dir(root.join(dir)).unwrap();
    fs::write(root.join(dir).join("generated.js"), dir).unwrap();
  }
  let link = root.join("current");
  symlink("A", &link).unwrap();
  let watcher = FsWatcher::new(
    FsWatcherOptions {
      follow_symlinks: true,
      aggregate_timeout: Some(50),
      ..Default::default()
    },
    Default::default(),
  );
  let (tx, mut rx) = mpsc::unbounded_channel();
  watcher
    .watch(
      (empty(), empty()),
      ([InternedPath::from(&link)].into_iter(), empty()),
      (empty(), empty()),
      UNIX_EPOCH,
      Box::new(Events(tx.clone())),
      Box::new(Events(tx)),
    )
    .await;
  assert!(received(&mut rx, link.as_str(), false).await, "initial scan");
  let staged = root.join("next");
  symlink("missing/../B", &staged).unwrap();
  fs::rename(&staged, &link).unwrap();
  assert!(received(&mut rx, link.as_str(), false).await, "switch current");

  assert!(!link.exists());
  let (files, _) = watcher.collect_time_info_entries();
  let indexed = files.iter().any(|(p, _)| p == root.join("B/generated.js").as_str());
  fs::write(root.join("B/generated.js"), "irrelevant").unwrap();
  let notified = received(&mut rx, link.as_str(), false).await;
  assert!(!link.exists());
  watcher.close().await.unwrap();
  println!("indexed_B={indexed} edit_B={notified}");
}
