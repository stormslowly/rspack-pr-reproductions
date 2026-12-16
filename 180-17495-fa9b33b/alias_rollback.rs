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

async fn received(rx: &mut mpsc::UnboundedReceiver<Batch>, file: &str) -> bool {
  let Ok(batch) = timeout(Duration::from_secs(2), rx.recv()).await else {
    return false;
  };
  let paths = FxHashSet::from_iter([file.to_string()]);
  assert_eq!(batch.unwrap(), (paths, FxHashSet::default()));
  true
}

#[tokio::main(flavor = "current_thread")]
async fn main() {
  let tmp = tempfile::tempdir().unwrap();
  let root = tmp.path().canonicalize().unwrap().assert_utf8();
  for dir in ["A", "B"] {
    fs::create_dir(root.join(dir)).unwrap();
    fs::write(root.join(dir).join("index.js"), dir).unwrap();
  }
  symlink("A", root.join("stable")).unwrap();
  let link = root.join("current");
  symlink("A", &link).unwrap();
  let file = link.join("index.js");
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
      ([InternedPath::from(&file)].into_iter(), empty()),
      (empty(), empty()),
      (empty(), empty()),
      UNIX_EPOCH,
      Box::new(Events(tx.clone())),
      Box::new(Events(tx.clone())),
    )
    .await;
  assert!(received(&mut rx, file.as_str()).await, "initial scan");
  let a = root.join("A/index.js");
  for dir in ["B", "stable"] {
    let next = root.join("next");
    symlink(dir, &next).unwrap();
    fs::rename(next, &link).unwrap();
    assert!(received(&mut rx, file.as_str()).await, "switch to {dir}");
  }

  assert_eq!(fs::canonicalize(&file).unwrap(), a.as_std_path());
  watcher
    .watch(
      (empty(), empty()),
      (empty(), empty()),
      (empty(), empty()),
      std::time::SystemTime::now(),
      Box::new(Events(tx.clone())),
      Box::new(Events(tx)),
    )
    .await;
  fs::write(&a, "edited").unwrap();
  let edited = received(&mut rx, file.as_str()).await;
  fs::write(root.join("B/index.js"), "obsolete").unwrap();
  let stale = received(&mut rx, file.as_str()).await;
  assert_eq!(fs::read_to_string(&file).unwrap(), "edited");
  watcher.close().await.unwrap();
  println!("edit_A={edited} edit_B={stale}");
}
