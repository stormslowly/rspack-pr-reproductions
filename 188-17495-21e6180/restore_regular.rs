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

async fn drain(rx: &mut mpsc::UnboundedReceiver<Batch>) {
  while timeout(Duration::from_millis(500), rx.recv()).await.is_ok() {}
}

async fn observed(rx: &mut mpsc::UnboundedReceiver<Batch>, file: &str, removed: bool) -> bool {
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
  fs::create_dir(root.join("A")).unwrap();
  symlink("A", root.join("current")).unwrap();
  let pkg = root.join("A/pkg");
  let backup = root.join("backup");
  let source = root.join("src");
  let file = root.join("current/pkg/entry.js");
  let other = source.join("entry.js");
  fs::create_dir(&pkg).unwrap();
  fs::create_dir(&source).unwrap();
  fs::write(&file, "original").unwrap();
  fs::write(&other, "source").unwrap();
  let watcher = FsWatcher::new(
    FsWatcherOptions {
      follow_symlinks: true,
      aggregate_timeout: Some(50),
      ..Default::default()
    },
    Default::default(),
  );
  let (tx, mut rx) = mpsc::unbounded_channel();
  let subscribe = |added: Vec<InternedPath>, start| {
    watcher.watch(
      (added.into_iter(), empty()),
      (empty(), empty()),
      (empty(), empty()),
      start,
      Box::new(Events(tx.clone())),
      Box::new(Events(tx.clone())),
    )
  };
  subscribe(vec![InternedPath::from(&file)], UNIX_EPOCH).await;
  assert!(
    observed(&mut rx, file.as_str(), false).await,
    "initial scan"
  );
  fs::rename(&pkg, &backup).unwrap();
  assert!(observed(&mut rx, file.as_str(), true).await, "move package");
  symlink("../src", &pkg).unwrap();
  drain(&mut rx).await;
  assert_eq!(fs::read_to_string(&file).unwrap(), "source");
  fs::remove_file(&pkg).unwrap();
  drain(&mut rx).await;
  fs::rename(&backup, &pkg).unwrap();
  drain(&mut rx).await;
  subscribe(vec![], std::time::SystemTime::now()).await;
  drain(&mut rx).await;
  assert_eq!(fs::read_to_string(&file).unwrap(), "original");
  fs::write(&file, "edited").unwrap();
  assert_eq!(fs::read_to_string(pkg.join("entry.js")).unwrap(), "edited");
  let active = observed(&mut rx, file.as_str(), false).await;
  fs::write(&other, "obsolete").unwrap();
  assert_eq!(fs::read_to_string(&file).unwrap(), "edited");
  let obsolete = observed(&mut rx, file.as_str(), false).await;
  watcher.close().await.unwrap();
  println!("active={active} obsolete={obsolete}");
}
