use rspack_paths::{AssertUtf8, InternedPath};
use rspack_util::fx_hash::FxHashSet;
use rspack_watcher::{
  EventAggregateHandler, EventHandler, FsWatcher, FsWatcherIgnored, FsWatcherOptions, TimeInfoEntry,
};
use std::{
  fs,
  iter::{empty, once},
  os::unix::fs::PermissionsExt,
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
  use tokio::time::{sleep, timeout};
  let tmp = tempfile::tempdir().unwrap();
  let root = tmp.path().canonicalize().unwrap().assert_utf8();
  let dir = root.join("src");
  let child = dir.join("generated");
  let existing = child.join("before.js");
  let later = child.join("after.js");
  let signal = root.join("marker");
  let entry = dir.join("entry.js");
  fs::create_dir_all(&child).unwrap();
  fs::write(&entry, "entry").unwrap();
  fs::write(&existing, "before").unwrap();
  fs::set_permissions(&child, fs::Permissions::from_mode(0o111)).unwrap();
  assert_eq!(
    fs::read_dir(&child).unwrap_err().kind(),
    std::io::ErrorKind::PermissionDenied
  );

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
      (once(InternedPath::from(signal.clone())), empty()),
      SystemTime::now(),
      Box::new(capture.clone()),
      Box::new(capture.clone()),
    )
    .await;
  watcher
    .watch(
      (empty(), empty()),
      (once(InternedPath::from(dir.clone())), empty()),
      (empty(), empty()),
      SystemTime::now(),
      Box::new(capture.clone()),
      Box::new(capture),
    )
    .await;
  sleep(Duration::from_millis(350)).await;
  while let Ok((kind, path)) = rx.try_recv() {
    assert_ne!(kind, "error", "{path}");
  }

  let indexed = |file: &rspack_paths::Utf8Path| {
    watcher
      .collect_time_info_entries()
      .0
      .iter()
      .any(|(p, t)| p.as_str() == file.as_str() && matches!(t, TimeInfoEntry::Entry { .. }))
  };
  assert!(!indexed(&existing));
  fs::set_permissions(&child, fs::Permissions::from_mode(0o700)).unwrap();
  timeout(Duration::from_secs(5), async {
    while !indexed(&existing) {
      sleep(Duration::from_millis(20)).await;
    }
  })
  .await
  .expect("no recovery scan");
  sleep(Duration::from_millis(350)).await;
  while let Ok((kind, path)) = rx.try_recv() {
    assert_ne!(kind, "error", "{path}");
  }
  fs::write(&later, "after").unwrap();
  fs::write(&signal, "signal").unwrap();
  let mut raw = false;
  let mut aggregate = false;
  let mut marker = false;
  let deadline = tokio::time::Instant::now() + Duration::from_secs(1);
  while let Ok(Some((kind, path))) = tokio::time::timeout_at(deadline, rx.recv()).await {
    assert_ne!(kind, "error", "{path}");
    raw |= kind == "change" && path == later.as_str();
    aggregate |= kind == "changed" && path == dir.as_str();
    marker |= kind == "change" && path == signal.as_str();
  }
  let timestamp = indexed(&later);
  watcher.close().await.unwrap();
  println!("recovered=true marker={marker} raw={raw} aggregate={aggregate} timestamp={timestamp}");
}
