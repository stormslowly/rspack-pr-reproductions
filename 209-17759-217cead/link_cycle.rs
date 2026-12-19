use rspack_paths::{AssertUtf8, InternedPath};
use rspack_util::fx_hash::FxHashSet;
use rspack_watcher::{
  EventAggregateHandler, EventHandler, FsWatcher, FsWatcherIgnored, FsWatcherOptions, TimeInfoEntry,
};
use std::{
  fs,
  iter::{empty, once},
  os::unix::fs::symlink,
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
  let tmp = tempfile::tempdir().unwrap();
  let root = tmp.path().canonicalize().unwrap().assert_utf8();
  let dir = root.join("a");
  let target = root.join("b");
  let entry = dir.join("index.js");
  let link = dir.join("node_modules/b");
  let start = SystemTime::now() - Duration::from_secs(1);
  fs::create_dir_all(dir.join("node_modules")).unwrap();
  fs::create_dir_all(target.join("node_modules")).unwrap();
  fs::write(&entry, "a").unwrap();
  fs::write(target.join("index.js"), "b").unwrap();
  symlink(&target, &link).unwrap();
  symlink(&dir, target.join("node_modules/a")).unwrap();

  let (tx, mut rx) = mpsc::unbounded_channel();
  let capture = Capture(tx);
  let watcher = FsWatcher::new(
    FsWatcherOptions {
      follow_symlinks: true,
      poll_interval: None,
      aggregate_timeout: Some(50),
    },
    FsWatcherIgnored::None,
  );
  watcher
    .watch(
      (once(InternedPath::from(entry)), empty()),
      (empty(), empty()),
      (empty(), empty()),
      start,
      Box::new(capture.clone()),
      Box::new(capture.clone()),
    )
    .await;
  tokio::time::sleep(Duration::from_millis(250)).await;
  while let Ok((kind, path)) = rx.try_recv() {
    assert_ne!(kind, "error", "{path}");
  }
  watcher
    .watch(
      (empty(), empty()),
      (once(InternedPath::from(dir.clone())), empty()),
      (empty(), empty()),
      start,
      Box::new(capture.clone()),
      Box::new(capture),
    )
    .await;
  tokio::time::sleep(Duration::from_millis(500)).await;
  let (files, _) = watcher.collect_time_info_entries();
  let index = link.join("index.js");
  assert!(files.iter().any(
    |(path, val)| path.as_str() == index.as_str() && matches!(val, TimeInfoEntry::Entry { .. })
  ));
  let alias = link.join("node_modules/a/index.js");
  let duplicate = files.iter().any(|(path, val)| {
    path.as_str() == alias.as_str() && matches!(val, TimeInfoEntry::Entry { .. })
  });
  let mut alias_change = false;
  let mut context_change = false;
  while let Ok((kind, path)) = rx.try_recv() {
    assert_ne!(kind, "error", "{path}");
    alias_change |= kind == "change" && path == alias.as_str();
    context_change |= kind == "changed" && path == dir.as_str();
  }
  println!("duplicate={duplicate} alias_change={alias_change} context_change={context_change}");
  watcher.close().await.unwrap();
}
