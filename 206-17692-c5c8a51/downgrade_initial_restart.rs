use std::{
  fs,
  iter::{empty, once},
  sync::{
    Arc,
    atomic::{AtomicBool, Ordering},
  },
  time::{Duration, SystemTime},
};

use rspack_paths::{AssertUtf8, InternedPath};
use rspack_util::fx_hash::FxHashSet;
use rspack_watcher::{
  EventAggregateHandler, EventHandler, FsWatcher, FsWatcherIgnored, FsWatcherOptions, IgnoredFn,
  TimeInfoEntry,
};
use tokio::sync::{Notify, mpsc};

#[derive(Clone)]
struct Capture(mpsc::UnboundedSender<(String, String)>);

impl EventAggregateHandler for Capture {
  fn on_event_handle(&self, changed: FxHashSet<String>, deleted: FxHashSet<String>) {
    for p in changed {
      let _ = self.0.send(("changed".into(), p));
    }
    for p in deleted {
      let _ = self.0.send(("deleted".into(), p));
    }
  }
  fn on_error(&self, err: rspack_error::Error) {
    let _ = self.0.send(("error".into(), err.to_string()));
  }
}

impl EventHandler for Capture {
  fn on_change(&self, path: String) -> rspack_error::Result<()> {
    let _ = self.0.send(("change".into(), path));
    Ok(())
  }
  fn on_delete(&self, path: String) -> rspack_error::Result<()> {
    let _ = self.0.send(("remove".into(), path));
    Ok(())
  }
}

#[tokio::main(flavor = "current_thread")]
async fn main() {
  let tmp = tempfile::tempdir().unwrap();
  let base = tmp.path().canonicalize().unwrap().assert_utf8();
  let dir = base.join("dir");
  let old = base.join("old");
  let stage = base.join("stage");
  let sub = dir.join("sub");
  let sub_b = sub.join("b.js");
  let sub_after = sub.join("after.js");
  let marker = base.join("marker");

  fs::create_dir_all(&sub).unwrap();
  fs::write(&sub_b, "export default 'b';").unwrap();
  let n = 4000usize;
  for i in 0..n {
    fs::write(dir.join(format!("f_{i:04}.js")), "x").unwrap();
  }
  // Prepare stage with identical layout (so replaced_on_disk scan sees dir/sub + 4000 files).
  fs::create_dir_all(stage.join("sub")).unwrap();
  fs::write(stage.join("sub/b.js"), "export default 'b2';").unwrap();
  for i in 0..n {
    fs::write(stage.join(format!("f_{i:04}.js")), "y").unwrap();
  }

  let trigger = dir.join(format!("f_{:04}.js", n - 1));
  let f0 = InternedPath::from(dir.join("f_0000.js"));
  let dir_p = InternedPath::from(dir.clone());
  let marker_p = InternedPath::from(marker.clone());

  let armed = Arc::new(AtomicBool::new(false));
  let entered = Arc::new(Notify::new());
  let gate = Arc::new(Notify::new());
  let released = Arc::new(AtomicBool::new(false));
  let entered_flag = Arc::new(AtomicBool::new(false));

  let armed_c = Arc::clone(&armed);
  let entered_c = Arc::clone(&entered);
  let gate_c = Arc::clone(&gate);
  let released_c = Arc::clone(&released);
  let entered_flag_c = Arc::clone(&entered_flag);
  let trigger_c = trigger.clone();
  let ignored: IgnoredFn = Arc::new(move |candidate: String| {
    let pause = armed_c.load(Ordering::SeqCst)
      && candidate == trigger_c.as_str()
      && !entered_flag_c.swap(true, Ordering::SeqCst);
    let entered = Arc::clone(&entered_c);
    let gate = Arc::clone(&gate_c);
    let released = Arc::clone(&released_c);
    Box::pin(async move {
      if pause {
        entered.notify_waiters();
        while !released.load(Ordering::SeqCst) {
          gate.notified().await;
        }
      }
      false
    })
  });

  let (tx, mut rx) = mpsc::unbounded_channel();
  let capture = Capture(tx);
  let watcher = FsWatcher::new(
    FsWatcherOptions {
      follow_symlinks: true,
      poll_interval: None,
      aggregate_timeout: Some(50),
    },
    FsWatcherIgnored::Function(ignored),
  );

  // Step 1: watch file f_0000.js inside dir (so dir is warm, non-nested, knows dir/sub).
  watcher
    .watch(
      (once(f0.clone()), empty()),
      (empty(), empty()),
      (once(marker_p.clone()), empty()),
      SystemTime::now(),
      Box::new(capture.clone()),
      Box::new(capture.clone()),
    )
    .await;

  // Step 2: arm pause on last file, then replace dir in place via rename.
  armed.store(true, Ordering::SeqCst);
  fs::rename(&dir, &old).unwrap();
  fs::rename(&stage, &dir).unwrap();

  tokio::time::timeout(Duration::from_secs(5), entered.notified())
    .await
    .expect("timed out waiting for recovery scan to hit trigger file");

  // Release so both base and head pass check_current() and enter stat_accepted_entries.
  released.store(true, Ordering::SeqCst);
  gate.notify_waiters();
  tokio::time::sleep(Duration::from_millis(3)).await;

  // Promote dir to explicit watched directory (NestedAttachPlan::RescanSelf -> request_again(Initial)).
  watcher
    .watch(
      (once(f0), empty()),
      (once(dir_p), empty()),
      (once(marker_p), empty()),
      SystemTime::now(),
      Box::new(capture.clone()),
      Box::new(capture),
    )
    .await;

  fs::write(&sub_after, "export default 'after';").unwrap();
  fs::write(&marker, "done").unwrap();

  let mut after_raw = false;
  let deadline = tokio::time::Instant::now() + Duration::from_secs(5);
  while let Ok(Some((kind, path))) = tokio::time::timeout(
    deadline.saturating_duration_since(tokio::time::Instant::now()),
    rx.recv(),
  )
  .await
  {
    assert_ne!(kind, "error", "{path}");
    if kind == "change" && path == sub_after.as_str() {
      after_raw = true;
    }
    if kind == "change" && path == marker.as_str() {
      break;
    }
  }
  tokio::time::sleep(Duration::from_millis(500)).await;
  while let Ok((kind, path)) = rx.try_recv() {
    assert_ne!(kind, "error", "{path}");
    if kind == "change" && path == sub_after.as_str() {
      after_raw = true;
    }
  }

  let (files, _) = watcher.collect_time_info_entries();
  watcher.close().await.unwrap();

  let b_ts = files
    .iter()
    .any(|(p, t)| p == sub_b.as_str() && matches!(t, TimeInfoEntry::Entry { .. }));
  let after_ts = files
    .iter()
    .any(|(p, t)| p == sub_after.as_str() && matches!(t, TimeInfoEntry::Entry { .. }));
  println!("sub_b_ts={b_ts} sub_after_raw={after_raw} sub_after_ts={after_ts}");
}
