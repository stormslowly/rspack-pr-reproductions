use std::{
  fs,
  os::unix::fs::symlink,
  sync::{
    Arc,
    atomic::{AtomicBool, Ordering},
  },
  time::{Duration, SystemTime},
};

use rspack_paths::{AssertUtf8, InternedPath};
use rspack_util::fx_hash::FxHashSet;
use rspack_watcher::{EventAggregateHandler, EventHandler, FsWatcher, FsWatcherOptions};
use tokio::sync::mpsc;

struct Probe {
  errors: mpsc::UnboundedSender<String>,
  had_error: Arc<AtomicBool>,
}

impl EventAggregateHandler for Probe {
  fn on_event_handle(&self, _: FxHashSet<String>, _: FxHashSet<String>) {}
  fn on_error(&self, error: rspack_error::Error) {
    self.had_error.store(true, Ordering::SeqCst);
    let _ = self.errors.send(error.to_string());
  }
}

impl EventHandler for Probe {}

async fn run_watch(
  watcher: &FsWatcher,
  missing: (Vec<InternedPath>, Vec<InternedPath>),
) -> Option<String> {
  let (tx_e, mut rx_e) = mpsc::unbounded_channel();
  let had_error = Arc::new(AtomicBool::new(false));
  watcher
    .watch(
      (std::iter::empty(), std::iter::empty()),
      (std::iter::empty(), std::iter::empty()),
      (missing.0.into_iter(), missing.1.into_iter()),
      SystemTime::now(),
      Box::new(Probe {
        errors: tx_e.clone(),
        had_error: Arc::clone(&had_error),
      }),
      Box::new(Probe {
        errors: tx_e,
        had_error: Arc::clone(&had_error),
      }),
    )
    .await;
  if let Ok(err) = rx_e.try_recv() {
    Some(err)
  } else if had_error.load(Ordering::SeqCst) {
    Some("unknown error".into())
  } else {
    None
  }
}

#[tokio::main(flavor = "current_thread")]
async fn main() {
  let root_arg = std::env::args().nth(1).expect("pass a scratch root directory");
  let root = fs::canonicalize(root_arg).expect("canonicalize root").assert_utf8();

  let outer = root.join("outer");
  let sub2 = outer.join("sub2");
  fs::create_dir_all(&sub2).expect("create outer/sub2");
  let target = root.join("target");
  fs::create_dir(&target).expect("create target");
  let link = sub2.join("link");
  symlink(&target, &link).expect("create symlink");

  let outer_missing = InternedPath::from(outer.join("absent/deep/x.js"));
  let sub_missing = InternedPath::from(link.join("sub/entry.js"));

  let watcher = FsWatcher::new(
    FsWatcherOptions {
      aggregate_timeout: Some(20),
      ..Default::default()
    },
    Default::default(),
  );

  let err1 = run_watch(&watcher, (vec![outer_missing.clone(), sub_missing], vec![])).await;
  assert_eq!(err1, None, "cycle 1 must succeed");

  // Delete the external symlink target so `outer/sub2/link` becomes a dangling symlink.
  fs::remove_dir(&target).expect("remove target");
  tokio::time::sleep(Duration::from_millis(200)).await;

  // Drop `outer_missing` so the recursive watch on `outer` leaves the plan.
  match run_watch(&watcher, (vec![], vec![outer_missing])).await {
    None => println!("OK"),
    Some(err) => println!("ERROR: {err}"),
  }

  let _ = watcher.close().await;
}
