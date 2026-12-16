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
  let directory = match std::env::args().nth(1).as_deref() {
    Some("directory") => true,
    Some("leaf") => false,
    _ => panic!("use directory or leaf"),
  };
  if !directory {
    symlink("generated.js", root.join("A/entry.js")).unwrap();
    fs::write(root.join("B/entry.js"), "B").unwrap();
  }
  let link = root.join("current");
  symlink("A", &link).unwrap();
  let name = if directory {
    "generated.js"
  } else {
    "entry.js"
  };
  let file = link.join(name);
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
  assert!(
    received(&mut rx, file.as_str(), false).await,
    "initial scan"
  );
  let a = root.join("A/generated.js");
  if directory {
    fs::rename(root.join("A"), root.join("old-A")).unwrap();
  } else {
    fs::remove_file(&a).unwrap();
  }
  assert!(received(&mut rx, file.as_str(), true).await, "removal");

  for dir in ["B", "A"] {
    let next = root.join("next");
    symlink(dir, &next).unwrap();
    fs::rename(next, &link).unwrap();
    assert!(
      received(&mut rx, file.as_str(), false).await,
      "switch to {dir}"
    );
  }

  assert!(!file.exists());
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
  if directory {
    fs::create_dir(root.join("A")).unwrap();
  }
  fs::write(&a, "generated").unwrap();
  let created = received(&mut rx, file.as_str(), false).await;
  fs::write(&a, "edited").unwrap();
  let edited = received(&mut rx, file.as_str(), false).await;
  fs::write(root.join("B").join(name), "obsolete").unwrap();
  let stale = received(&mut rx, file.as_str(), false).await;
  assert_eq!(fs::read_to_string(&file).unwrap(), "edited");
  watcher.close().await.unwrap();
  println!("create_A={created} edit_A={edited} edit_B={stale}");
}
