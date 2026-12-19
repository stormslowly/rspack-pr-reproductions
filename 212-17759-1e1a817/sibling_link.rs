use rspack_paths::{AssertUtf8, InternedPath};
use rspack_util::fx_hash::FxHashSet;
use rspack_watcher::{
  EventAggregateHandler, EventHandler, FsWatcher, FsWatcherIgnored, FsWatcherOptions, TimeInfoEntry,
};
use std::{
  fs,
  iter::{empty, once},
  sync::{
    Arc,
    atomic::{AtomicBool, Ordering},
  },
  time::{Duration, SystemTime},
};
use tokio::sync::mpsc;

#[derive(Clone)]
struct Capture(mpsc::UnboundedSender<(String, String)>);

impl EventAggregateHandler for Capture {
  fn on_event_handle(&self, changed: FxHashSet<String>, deleted: FxHashSet<String>) {
    for p in changed {
      self.0.send(("changed".into(), p)).unwrap();
    }
    for p in deleted {
      self.0.send(("deleted".into(), p)).unwrap();
    }
  }
  fn on_error(&self, err: rspack_error::Error) {
    self.0.send(("error".into(), err.to_string())).unwrap();
  }
}

impl EventHandler for Capture {
  fn on_change(&self, path: String) -> rspack_error::Result<()> {
    self.0.send(("change".into(), path)).unwrap();
    Ok(())
  }
  fn on_delete(&self, path: String) -> rspack_error::Result<()> {
    self.0.send(("remove".into(), path)).unwrap();
    Ok(())
  }
}

#[tokio::main(flavor = "current_thread")]
async fn main() {
  use tokio::sync::Notify;
  use tokio::time::{sleep, timeout};
  let tmp = tempfile::tempdir().unwrap();
  let root = tmp.path().canonicalize().unwrap().assert_utf8();
  let dir = root.join("src");
  let stale = dir.join("alias");
  let live = dir.join("ignored/index.js");
  let entry = dir.join("entry.js");
  fs::create_dir_all(&stale).unwrap();
  let sibling = dir.join("ignored");
  let marker = root.join("marker");
  let alias = stale.join("index.js");
  fs::create_dir(&sibling).unwrap();

  fs::write(&entry, "entry").unwrap();
  fs::write(&live, "before").unwrap();

  let armed = Arc::new(AtomicBool::new(false));
  let entered = Arc::new(Notify::new());
  let release = Arc::new(Notify::new());
  let ignored = {
    let armed = armed.clone();
    let entered = entered.clone();
    let release = release.clone();
    let stale = stale.clone();
    let excluded = sibling.clone();
    FsWatcherIgnored::Function(Arc::new(move |path| {
      let ignore = std::path::Path::new(&path).starts_with(excluded.as_std_path());
      let pause = path == stale.as_str() && armed.swap(false, Ordering::SeqCst);
      let entered = entered.clone();
      let release = release.clone();
      Box::pin(async move {
        if pause {
          entered.notify_one();
          release.notified().await;
        }
        ignore
      })
    }))
  };
  let (tx, mut rx) = mpsc::unbounded_channel();
  let capture = Capture(tx);
  let watcher = FsWatcher::new(
    FsWatcherOptions {
      follow_symlinks: true,
      poll_interval: None,
      aggregate_timeout: Some(50),
    },
    ignored,
  );
  watcher
    .watch(
      (once(InternedPath::from(entry)), empty()),
      (empty(), empty()),
      (empty(), empty()),
      SystemTime::now(),
      Box::new(capture.clone()),
      Box::new(capture.clone()),
    )
    .await;
  armed.store(true, Ordering::SeqCst);
  fs::remove_dir(&stale).unwrap();
  std::os::unix::fs::symlink(&sibling, &stale).unwrap();
  timeout(Duration::from_secs(5), entered.notified())
    .await
    .unwrap();
  watcher
    .watch(
      (empty(), empty()),
      (once(InternedPath::from(dir.clone())), empty()),
      (once(InternedPath::from(marker.clone())), empty()),
      SystemTime::now(),
      Box::new(capture.clone()),
      Box::new(capture),
    )
    .await;
  release.notify_one();
  sleep(Duration::from_millis(400)).await;
  while let Ok((kind, path)) = rx.try_recv() {
    assert_ne!(kind, "error", "{path}");
  }
  let (files, _) = watcher.collect_time_info_entries();
  let indexed = files.iter().any(|(path, val)| {
    (path.as_str() == alias.as_str() || path.as_str() == live.as_str())
      && matches!(val, TimeInfoEntry::Entry { .. })
  });
  fs::write(&live, "after").unwrap();
  fs::write(&marker, "signal").unwrap();
  sleep(Duration::from_millis(800)).await;
  let mut raw = false;
  let mut aggregate = false;
  let mut signal = false;
  while let Ok((kind, path)) = rx.try_recv() {
    assert_ne!(kind, "error", "{path}");
    raw |= kind == "change" && path == alias.as_str();
    signal |= kind == "change" && path == marker.as_str();
    aggregate |= kind == "changed" && path == dir.as_str();
  }
  watcher.close().await.unwrap();
  println!("marker={signal} indexed={indexed} alias_change={raw} aggregate={aggregate}");
}
