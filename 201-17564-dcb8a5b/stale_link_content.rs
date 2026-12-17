use std::{
  fs,
  iter::empty,
  os::unix::fs::symlink,
  process::Command,
  time::{Duration, SystemTime, UNIX_EPOCH},
};

use rspack_paths::{AssertUtf8, InternedPath, Utf8Path};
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

fn create_aged_link(target: &str, path: &Utf8Path) {
  symlink(target, path).unwrap();
  let status = Command::new("touch")
    .args(["-h", "-t", "200001010000", path.as_str()])
    .status()
    .unwrap();
  assert!(status.success());
}

async fn received(
  rx: &mut mpsc::UnboundedReceiver<Batch>,
  file: &str,
  wait: Duration,
) -> bool {
  let Ok(batch) = timeout(wait, rx.recv()).await else {
    return false;
  };
  let paths = FxHashSet::from_iter([file.to_string()]);
  assert_eq!(batch.unwrap(), (paths, FxHashSet::default()));
  true
}

async fn drain(rx: &mut mpsc::UnboundedReceiver<Batch>) {
  while let Ok(Some(_)) = timeout(Duration::from_millis(300), rx.recv()).await {}
}

#[tokio::main(flavor = "current_thread")]
async fn main() {
  let tmp = tempfile::tempdir().unwrap();
  let root = tmp.path().canonicalize().unwrap().assert_utf8();
  let a = root.join("a.js");
  let b = root.join("b.js");
  fs::write(&a, "a").unwrap();
  fs::write(&b, "b").unwrap();

  let workspace = root.join("ws");
  let pkg = workspace.join("pkg");
  let staged_pkg = root.join("staged_pkg");
  fs::create_dir_all(&pkg).unwrap();
  fs::create_dir_all(&staged_pkg).unwrap();
  create_aged_link("../../a.js", &pkg.join("entry.js"));
  create_aged_link("../../b.js", &staged_pkg.join("entry.js"));
  symlink("ws", root.join("current")).unwrap();

  let logical = root.join("current/pkg/entry.js");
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
    received(&mut rx, logical.as_str(), Duration::from_secs(2)).await,
    "initial scan"
  );

  fs::rename(&pkg, root.join("old_pkg")).unwrap();
  drain(&mut rx).await;
  fs::rename(&staged_pkg, &pkg).unwrap();
  assert!(
    received(&mut rx, logical.as_str(), Duration::from_secs(2)).await,
    "restored pkg pointing to b"
  );
  rewatch(&tx).await;
  drain(&mut rx).await;

  fs::write(&b, "b-edited").unwrap();
  assert!(
    received(&mut rx, logical.as_str(), Duration::from_secs(2)).await,
    "switched to b"
  );
  rewatch(&tx).await;
  drain(&mut rx).await;

  let next = pkg.join("next");
  create_aged_link("../../a.js", &next);
  fs::rename(&next, pkg.join("entry.js")).unwrap();
  let retarget = received(&mut rx, logical.as_str(), Duration::from_secs(2)).await;

  rewatch(&tx).await;
  drain(&mut rx).await;
  assert_eq!(fs::canonicalize(&logical).unwrap(), a.as_std_path());
  assert_eq!(fs::read_to_string(&logical).unwrap(), "a");

  fs::write(&a, "a-active").unwrap();
  let edit_a = received(&mut rx, logical.as_str(), Duration::from_secs(2)).await;

  fs::write(&b, "b-stale").unwrap();
  let edit_b = received(&mut rx, logical.as_str(), Duration::from_millis(1500)).await;

  watcher.close().await.unwrap();
  println!("retarget={retarget} edit_a={edit_a} edit_b={edit_b}");
}
