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
  for dir in ["A"] {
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
      Box::new(Events(tx.clone())),
    )
    .await;
  assert!(received(&mut rx, link.as_str(), false).await, "initial scan");

  let drain = async |rx: &mut mpsc::UnboundedReceiver<Batch>| {
    while let Ok(Some(_)) = timeout(Duration::from_millis(300), rx.recv()).await {}
  };
  let replace = |destination: &str| {
    let next = root.join("next");
    symlink(destination, &next).unwrap();
    fs::rename(next, &link).unwrap();
  };

  fs::create_dir(root.join("build")).unwrap();
  replace("build/tmp/../../A");
  let batch = timeout(Duration::from_secs(2), rx.recv()).await.unwrap().unwrap();
  let paths = FxHashSet::from_iter([link.to_string()]);
  let switch = if batch == (paths.clone(), FxHashSet::default()) {
    "change"
  } else {
    assert_eq!(batch, (FxHashSet::default(), paths));
    "remove"
  };
  assert!(!link.exists());
  fs::create_dir(root.join("build/tmp")).unwrap();
  drain(&mut rx).await;

  watcher.watch(
    (empty(), empty()), (empty(), empty()), (empty(), empty()),
    std::time::SystemTime::now(),
    Box::new(Events(tx.clone())), Box::new(Events(tx)),
  ).await;
  drain(&mut rx).await;
  assert_eq!(fs::canonicalize(&link).unwrap(), root.join("A").as_std_path());

  fs::write(root.join("A/generated.js"), "edited").unwrap();
  let edited = received(&mut rx, link.as_str(), false).await;

  fs::write(root.join("A/generated.js"), "second").unwrap();
  let second = received(&mut rx, link.as_str(), false).await;
  assert_eq!(fs::read_to_string(link.join("generated.js")).unwrap(), "second");
  watcher.close().await.unwrap();
  println!("switch={switch} edit_A={edited} second_edit={second}");
}
