use std::{
  fs,
  io::ErrorKind,
  iter::empty,
  os::unix::fs::{DirBuilderExt, PermissionsExt},
  sync::mpsc,
  time::{Duration, SystemTime},
};

use rspack_paths::InternedPath;
use rspack_util::fx_hash::FxHashSet;
use rspack_watcher::{
  EventAggregateHandler, EventHandler, FsWatcher, FsWatcherIgnored, TimeInfoEntry,
};

#[derive(Clone)]
struct Capture(mpsc::Sender<String>);

impl EventAggregateHandler for Capture {
  fn on_event_handle(&self, _: FxHashSet<String>, _: FxHashSet<String>) {}

  fn on_error(&self, err: rspack_error::Error) {
    self.0.send(format!("error: {err}")).unwrap();
  }
}

impl EventHandler for Capture {
  fn on_change(&self, path: String) -> rspack_error::Result<()> {
    self.0.send(path).unwrap();
    Ok(())
  }
}

#[tokio::main(flavor = "current_thread")]
async fn main() {
  let tmp = tempfile::tempdir().unwrap();
  let dir = tmp.path().join("generated");
  let file = dir.join("entry.js");
  let marker = tmp.path().join("marker");
  let context = InternedPath::from(dir.to_str().unwrap());
  let signal = InternedPath::from(marker.to_str().unwrap());
  let (tx, rx) = mpsc::channel();
  let capture = Capture(tx);
  let watcher = FsWatcher::new(Default::default(), FsWatcherIgnored::None);
  watcher
    .watch(
      (empty(), empty()),
      (std::iter::once(context), empty()),
      (std::iter::once(signal), empty()),
      SystemTime::now(),
      Box::new(capture.clone()),
      Box::new(capture),
    )
    .await;
  let next = || rx.recv_timeout(Duration::from_secs(5)).unwrap();
  fs::DirBuilder::new().mode(0o111).create(&dir).unwrap();
  assert_eq!(
    fs::read_dir(&dir).unwrap_err().kind(),
    ErrorKind::PermissionDenied
  );
  assert_eq!(next(), dir.to_str().unwrap());
  fs::set_permissions(&dir, fs::Permissions::from_mode(0o700)).unwrap();
  assert_eq!(next(), dir.to_str().unwrap());
  fs::write(&file, "export default 1").unwrap();
  fs::write(&marker, "done").unwrap();
  let mut changed = false;
  loop {
    let path = next();
    if path == marker.to_str().unwrap() {
      break;
    }
    assert!(!path.starts_with("error:"), "{path}");
    changed |= path == file.to_str().unwrap();
  }
  let deadline = std::time::Instant::now() + Duration::from_secs(1);
  while let Ok(path) =
    rx.recv_timeout(deadline.saturating_duration_since(std::time::Instant::now()))
  {
    assert!(!path.starts_with("error:"), "{path}");
    changed |= path == file.to_str().unwrap();
  }
  let (files, _) = watcher.collect_time_info_entries();
  let timestamp = files
    .iter()
    .any(|(p, t)| p == file.to_str().unwrap() && matches!(t, TimeInfoEntry::Entry { .. }));
  watcher.close().await.unwrap();
  println!("mkdir=true chmod=true marker=true child_event={changed} child_timestamp={timestamp}");
}
