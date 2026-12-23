use std::{
  fs,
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
  let temp = tempfile::tempdir().unwrap();
  let root = temp.path().canonicalize().unwrap().assert_utf8();
  let mut files = Vec::new();
  for mid in ["mid_a", "mid_b"] {
    for i in 0..12 {
      let d = root.join("group").join(mid).join(format!("sub_{i:02}"));
      fs::create_dir_all(&d).unwrap();
      let f = d.join("index.js");
      fs::write(&f, "v0").unwrap();
      set_old_mtime(&f);
      files.push(InternedPath::from(&f));
    }
  }
  for i in 0..12 {
    let d = root.join("group").join(format!("top_{i:02}"));
    fs::create_dir_all(&d).unwrap();
    let f = d.join("index.js");
    fs::write(&f, "v0").unwrap();
    set_old_mtime(&f);
    files.push(InternedPath::from(&f));
  }

  let (rec, mut rx) = Recorder::new();
  let watcher = FsWatcher::new(
    FsWatcherOptions {
      aggregate_timeout: Some(50),
      ..Default::default()
    },
    FsWatcherIgnored::None,
  );
  watcher
    .watch(
      (files.into_iter(), Vec::new().into_iter()),
      (Vec::new().into_iter(), Vec::new().into_iter()),
      (Vec::new().into_iter(), Vec::new().into_iter()),
      SystemTime::now(),
      Box::new(rec.clone()),
      Box::new(rec.clone()),
    )
    .await;

  // Warm-up barrier: confirm FSEvents is actively delivering before renaming.
  let warm_file = root.join("group/top_01/index.js");
  fs::write(&warm_file, "v1-warm").unwrap();
  let warmed = wait_for(&mut rx, 15000, || {
    rec
      .agg_changed
      .lock()
      .unwrap()
      .iter()
      .any(|p| p == warm_file.as_str())
  })
  .await;
  assert!(warmed, "warm-up event never arrived");
  rec.clear();
  while rx.try_recv().is_ok() {}

  let sample_file = root.join("group/mid_a/sub_00/index.js");
  let before_entry = watcher
    .collect_time_info_entries()
    .0
    .into_iter()
    .any(|(k, v)| k == sample_file.as_str() && matches!(v, TimeInfoEntry::Entry { .. }));

  // Rename intermediate directory `group/mid_a`.
  fs::rename(root.join("group/mid_a"), root.join("group/mid_a_moved")).unwrap();

  // Causal barrier: edit an unaffected file on the same FSEvents stream and wait for it.
  tokio::time::sleep(Duration::from_millis(200)).await;
  let ctrl_file = root.join("group/top_00/index.js");
  fs::write(&ctrl_file, "v1-control").unwrap();
  let control_changed = wait_for(&mut rx, 15000, || {
    rec
      .agg_changed
      .lock()
      .unwrap()
      .iter()
      .any(|p| p == ctrl_file.as_str())
  })
  .await;
  // Give a brief window for any remaining deletion batch to settle.
  tokio::time::sleep(Duration::from_millis(500)).await;

  let agg_deleted = rec.agg_deleted.lock().unwrap().len();
  let raw_deleted = rec.raw_deleted.lock().unwrap().len();
  let after_is_null = watcher
    .collect_time_info_entries()
    .0
    .into_iter()
    .any(|(k, v)| k == sample_file.as_str() && matches!(v, TimeInfoEntry::Null));

  println!(
    "before_entry={before_entry} agg_deleted={agg_deleted} raw_deleted={raw_deleted} after_is_null={after_is_null} control_changed={control_changed}"
  );
  watcher.close().await.unwrap();
}
