use std::{
  fs,
  iter::{empty, once},
  sync::Arc,
  time::{Duration, SystemTime},
};

use rspack_paths::InternedPath;
use rspack_util::fx_hash::FxHashSet;
use rspack_watcher::{
  EventAggregateHandler, EventHandler, FsWatcher, FsWatcherIgnored, TimeInfoEntry,
};
use tokio::sync::{Notify, mpsc};
use tokio::time::timeout;

const WAIT: Duration = Duration::from_secs(5);

#[derive(Clone)]
struct Capture(mpsc::UnboundedSender<(&'static str, String)>);

impl EventAggregateHandler for Capture {
  fn on_event_handle(&self, changed: FxHashSet<String>, deleted: FxHashSet<String>) {
    for path in changed {
      self.0.send(("changed", path)).unwrap();
    }
    for path in deleted {
      self.0.send(("deleted", path)).unwrap();
    }
  }
  fn on_error(&self, err: rspack_error::Error) {
    self.0.send(("error", err.to_string())).unwrap();
  }
}

impl EventHandler for Capture {
  fn on_change(&self, path: String) -> rspack_error::Result<()> {
    self.0.send(("change", path)).unwrap();
    Ok(())
  }
  fn on_delete(&self, path: String) -> rspack_error::Result<()> {
    self.0.send(("remove", path)).unwrap();
    Ok(())
  }
}

#[tokio::main(flavor = "current_thread")]
async fn main() {
  let tmp = tempfile::tempdir().unwrap();
  let dir = tmp.path().join("generated");
  let next = tmp.path().join("next");
  fs::create_dir(&dir).unwrap();
  fs::create_dir(&next).unwrap();
  let file = dir.join("entry.js");
  let sibling = dir.join("other.js");
  fs::write(&file, "old").unwrap();
  fs::File::open(&file)
    .unwrap()
    .set_modified(SystemTime::now() - Duration::from_secs(120))
    .unwrap();
  fs::write(next.join("marker"), "slow filter").unwrap();
  fs::write(next.join("other.js"), "other").unwrap();

  // Hold the directory notification until the replacement is in place.
  let moved = Arc::new(Notify::new());
  let listed = Arc::new(Notify::new());
  let release = Arc::new(Notify::new());
  let ignored = {
    let (m, l, r) = (moved.clone(), listed.clone(), release.clone());
    let parent = dir.to_str().unwrap().to_owned();
    let marker = dir.join("marker").to_str().unwrap().to_owned();
    let paused = Arc::new(std::sync::atomic::AtomicBool::new(false));
    FsWatcherIgnored::Function(Arc::new(move |path| {
      let (m, l, r) = (m.clone(), l.clone(), r.clone());
      let is_move = path == parent;
      let is_marker = path == marker && !paused.swap(true, std::sync::atomic::Ordering::SeqCst);
      Box::pin(async move {
        if is_move {
          m.notified().await;
        }
        if is_marker {
          l.notify_one();
          r.notified().await;
        }
        false
      })
    }))
  };
  let watcher = FsWatcher::new(Default::default(), ignored);
  let (tx, mut rx) = mpsc::unbounded_channel();
  let capture = Capture(tx);
  let subscribe = |path: &std::path::Path| {
    watcher.watch(
      (once(InternedPath::from(path.to_str().unwrap())), empty()),
      (empty(), empty()),
      (empty(), empty()),
      SystemTime::now(),
      Box::new(capture.clone()),
      Box::new(capture.clone()),
    )
  };
  timeout(WAIT, subscribe(&file)).await.unwrap();
  let tracked = || {
    watcher
      .collect_time_info_entries()
      .0
      .iter()
      .any(|(p, t)| p == file.to_str().unwrap() && matches!(t, TimeInfoEntry::Entry { .. }))
  };
  assert!(tracked());
  fs::rename(&dir, tmp.path().join("old")).unwrap();
  fs::rename(&next, &dir).unwrap();
  moved.notify_one();
  timeout(WAIT, listed.notified())
    .await
    .expect("recovery read_dir");
  // The recovery scan has listed the directory. Adding a sibling requests a rescan.
  fs::write(&file, "new").unwrap();
  timeout(WAIT, subscribe(&sibling)).await.unwrap();
  release.notify_one();
  let mut raw = Vec::new();
  let aggregate = timeout(WAIT, async {
    loop {
      let (kind, path) = rx.recv().await.unwrap();
      assert_ne!(kind, "error", "{path}");
      if path == file.to_str().unwrap() {
        if matches!(kind, "changed" | "deleted") {
          break kind;
        }
        raw.push(kind);
      }
    }
  })
  .await
  .expect("entry.js callback");
  assert_eq!(fs::read_to_string(&file).unwrap(), "new");
  println!(
    "entry.js raw={raw:?} aggregate={aggregate} present=true timestamp={}",
    tracked()
  );
  watcher.close().await.unwrap();
}
