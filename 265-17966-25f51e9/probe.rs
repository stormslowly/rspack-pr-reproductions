use std::{
  fs,
  os::unix::fs::symlink,
  sync::{Arc, Mutex},
  time::{Duration, SystemTime},
};

use rspack_paths::{AssertUtf8, InternedPath, Utf8PathBuf};
use rspack_util::fx_hash::FxHashSet;
use rspack_watcher::{
  EventAggregateHandler, EventHandler, FsWatcher, FsWatcherIgnored, FsWatcherOptions, TimeInfoEntry,
};
use tokio::sync::mpsc;

#[derive(Clone)]
struct Recorder {
  agg_changed: Arc<Mutex<Vec<String>>>,
  agg_deleted: Arc<Mutex<Vec<String>>>,
  raw_deleted: Arc<Mutex<Vec<String>>>,
  tx: mpsc::UnboundedSender<()>,
}

impl Recorder {
  fn new() -> (Self, mpsc::UnboundedReceiver<()>) {
    let (tx, rx) = mpsc::unbounded_channel();
    (
      Self {
        agg_changed: Arc::new(Mutex::new(Vec::new())),
        agg_deleted: Arc::new(Mutex::new(Vec::new())),
        raw_deleted: Arc::new(Mutex::new(Vec::new())),
        tx,
      },
      rx,
    )
  }

  fn clear(&self) {
    self.agg_changed.lock().unwrap().clear();
    self.agg_deleted.lock().unwrap().clear();
    self.raw_deleted.lock().unwrap().clear();
  }
}

impl EventAggregateHandler for Recorder {
  fn on_event_handle(&self, changed: FxHashSet<String>, deleted: FxHashSet<String>) {
    self.agg_changed.lock().unwrap().extend(changed);
    self.agg_deleted.lock().unwrap().extend(deleted);
    let _ = self.tx.send(());
  }
}

impl EventHandler for Recorder {
  fn on_delete(&self, deleted_file: String) -> rspack_error::Result<()> {
    self.raw_deleted.lock().unwrap().push(deleted_file);
    let _ = self.tx.send(());
    Ok(())
  }
}

fn set_old_mtime(path: &Utf8PathBuf) {
  let past = SystemTime::now() - Duration::from_secs(10);
  fs::OpenOptions::new()
    .write(true)
    .open(path)
    .unwrap()
    .set_modified(past)
    .unwrap();
}

async fn wait_for(rx: &mut mpsc::UnboundedReceiver<()>, ms: u64, pred: impl Fn() -> bool) -> bool {
  let deadline = tokio::time::Instant::now() + Duration::from_millis(ms);
  loop {
    if pred() {
      return true;
    }
    let rem = deadline.saturating_duration_since(tokio::time::Instant::now());
    if rem.is_zero() {
      return pred();
    }
    let _ = tokio::time::timeout(rem, rx.recv()).await;
  }
}

#[tokio::main]
async fn main() {
  let temp_real = tempfile::tempdir().unwrap();
  let temp_links = tempfile::tempdir().unwrap();
  let real_base = temp_real
    .path()
    .canonicalize()
    .unwrap()
    .assert_utf8()
    .join("real");
  let links_base = temp_links
    .path()
    .canonicalize()
    .unwrap()
    .assert_utf8()
    .join("links");
  fs::create_dir_all(&links_base).unwrap();

  let mut dirs = Vec::new();
  for i in 0..24 {
    let d = real_base.join(format!("d_{i:02}"));
    fs::create_dir_all(&d).unwrap();
    let f = d.join("index.js");
    fs::write(&f, "v0").unwrap();
    set_old_mtime(&f);
    dirs.push(InternedPath::from(&d));
  }
  let alias = links_base.join("alias");
  symlink(real_base.join("d_00"), &alias).unwrap();
  dirs.push(InternedPath::from(&alias));

  let (rec, mut rx) = Recorder::new();
  let watcher = FsWatcher::new(
    FsWatcherOptions {
      aggregate_timeout: Some(50),
      follow_symlinks: true,
      ..Default::default()
    },
    FsWatcherIgnored::None,
  );
  watcher
    .watch(
      (Vec::new().into_iter(), Vec::new().into_iter()),
      (dirs.into_iter(), Vec::new().into_iter()),
      (Vec::new().into_iter(), Vec::new().into_iter()),
      SystemTime::now(),
      Box::new(rec.clone()),
      Box::new(rec.clone()),
    )
    .await;

  // Warm-up barrier: confirm FSEvents is actively delivering before removing the symlink.
  let warm_dir = real_base.join("d_02");
  fs::write(warm_dir.join("index.js"), "v1-warm").unwrap();
  let warmed = wait_for(&mut rx, 15000, || {
    rec
      .agg_changed
      .lock()
      .unwrap()
      .iter()
      .any(|p| p == warm_dir.as_str())
  })
  .await;
  assert!(warmed, "warm-up event never arrived");
  rec.clear();
  while rx.try_recv().is_ok() {}

  let before_present = watcher
    .collect_time_info_entries()
    .1
    .into_iter()
    .any(|(k, v)| k == alias.as_str() && !matches!(v, TimeInfoEntry::Null));

  // Remove the symlink while its canonical target `real/d_00` remains intact.
  fs::remove_file(&alias).unwrap();

  // Causal barrier: edit a file in one of the folded real directories and wait for delivery.
  tokio::time::sleep(Duration::from_millis(200)).await;
  let ctrl_dir = real_base.join("d_01");
  fs::write(ctrl_dir.join("index.js"), "v1-control").unwrap();
  let control_changed = wait_for(&mut rx, 15000, || {
    rec
      .agg_changed
      .lock()
      .unwrap()
      .iter()
      .any(|p| p == ctrl_dir.as_str())
  })
  .await;
  tokio::time::sleep(Duration::from_millis(500)).await;

  let agg_deleted_alias = rec
    .agg_deleted
    .lock()
    .unwrap()
    .iter()
    .any(|p| p == alias.as_str());
  let raw_deleted_alias = rec
    .raw_deleted
    .lock()
    .unwrap()
    .iter()
    .any(|p| p == alias.as_str());
  let after_is_null = watcher
    .collect_time_info_entries()
    .1
    .into_iter()
    .any(|(k, v)| k == alias.as_str() && matches!(v, TimeInfoEntry::Null));

  println!(
    "before_present={before_present} agg_deleted_alias={agg_deleted_alias} raw_deleted_alias={raw_deleted_alias} after_is_null={after_is_null} control_changed={control_changed}"
  );
  watcher.close().await.unwrap();
}
