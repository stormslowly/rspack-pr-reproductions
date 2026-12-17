use std::{
  fs,
  iter::empty,
  os::unix::fs::symlink,
  time::{Duration, SystemTime, UNIX_EPOCH},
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

async fn received(
  rx: &mut mpsc::UnboundedReceiver<Batch>,
  file: &str,
  removed: bool,
  wait: Duration,
) -> bool {
  let Ok(batch) = timeout(wait, rx.recv()).await else {
    return false;
  };
  let paths = FxHashSet::from_iter([file.to_string()]);
  let none = FxHashSet::default();
  assert_eq!(
    batch.unwrap(),
    if removed { (none, paths) } else { (paths, none) }
  );
  true
}

async fn drain(rx: &mut mpsc::UnboundedReceiver<Batch>) {
  while let Ok(Some(_)) = timeout(Duration::from_millis(300), rx.recv()).await {}
}

#[tokio::main(flavor = "current_thread")]
async fn main() {
  let tmp = tempfile::tempdir().unwrap();
  let root = tmp.path().canonicalize().unwrap().assert_utf8();
  let app = root.join("app");
  let lib1 = root.join("packages/lib1");
  let lib2 = root.join("packages/lib2");
  let staged = root.join("staged");
  for dir in [&app, &lib1, &lib2, &staged] {
    fs::create_dir_all(dir).unwrap();
  }
  fs::write(lib2.join("entry.js"), "v2-initial").unwrap();
  symlink("../../packages/lib1", staged.join("lib")).unwrap();

  let logical = app.join("scope/lib/entry.js");
  let watcher = FsWatcher::new(
    FsWatcherOptions {
      follow_symlinks: true,
      aggregate_timeout: Some(50),
      ..Default::default()
    },
    Default::default(),
  );
  let (tx, mut rx) = mpsc::unbounded_channel();
  let rewatch = |tx: &mpsc::UnboundedSender<Batch>| {
    watcher.watch(
      (empty(), empty()),
      (empty(), empty()),
      (empty(), empty()),
      SystemTime::now(),
      Box::new(Events(tx.clone())),
      Box::new(Events(tx.clone())),
    )
  };

  watcher
    .watch(
      ([InternedPath::from(&logical)].into_iter(), empty()),
      (empty(), empty()),
      (empty(), empty()),
      UNIX_EPOCH,
      Box::new(Events(tx.clone())),
      Box::new(Events(tx.clone())),
    )
    .await;
  assert!(
    received(&mut rx, logical.as_str(), true, Duration::from_secs(2)).await,
    "initial missing"
  );

  fs::rename(&staged, app.join("scope")).unwrap();
  drain(&mut rx).await;
  rewatch(&tx).await;
  drain(&mut rx).await;

  let next = app.join("scope/next");
  symlink("../../packages/lib2", &next).unwrap();
  fs::rename(&next, app.join("scope/lib")).unwrap();
  let retarget = received(&mut rx, logical.as_str(), false, Duration::from_secs(2)).await;
  rewatch(&tx).await;
  drain(&mut rx).await;
  assert_eq!(
    fs::canonicalize(&logical).unwrap(),
    lib2.join("entry.js").as_std_path()
  );

  fs::write(lib2.join("entry.js"), "v2-edited").unwrap();
  let edit_v2 = received(&mut rx, logical.as_str(), false, Duration::from_secs(2)).await;
  assert_eq!(fs::read_to_string(&logical).unwrap(), "v2-edited");

  fs::write(lib1.join("entry.js"), "v1-stale").unwrap();
  let edit_v1 = received(&mut rx, logical.as_str(), false, Duration::from_millis(1500)).await;

  watcher.close().await.unwrap();
  println!("retarget={retarget} edit_v2={edit_v2} edit_v1={edit_v1}");
}
