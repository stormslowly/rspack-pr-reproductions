use std::{
  fs,
  time::{Duration, SystemTime},
};

use rspack_paths::{AssertUtf8, InternedPath};
use rspack_util::fx_hash::FxHashSet;
use rspack_watcher::{EventAggregateHandler, EventHandler, FsWatcher, FsWatcherOptions};
use tokio::sync::mpsc;

struct Record(mpsc::UnboundedSender<FxHashSet<String>>);
impl EventAggregateHandler for Record {
  fn on_event_handle(&self, changed: FxHashSet<String>, _: FxHashSet<String>) {
    let _ = self.0.send(changed);
  }
}
impl EventHandler for Record {}

async fn run_watch(
  watcher: &FsWatcher,
  dirs: (Vec<InternedPath>, Vec<InternedPath>),
  missing: (Vec<InternedPath>, Vec<InternedPath>),
  start_time: SystemTime,
) -> mpsc::UnboundedReceiver<FxHashSet<String>> {
  let (tx, rx) = mpsc::unbounded_channel();
  watcher
    .watch(
      (std::iter::empty(), std::iter::empty()),
      (dirs.0.into_iter(), dirs.1.into_iter()),
      (missing.0.into_iter(), missing.1.into_iter()),
      start_time,
      Box::new(Record(tx.clone())),
      Box::new(Record(tx)),
    )
    .await;
  rx
}

#[tokio::main(flavor = "current_thread")]
async fn main() {
  let root_arg = std::env::args().nth(1).expect("pass a scratch root directory");
  let root = fs::canonicalize(root_arg).expect("canonicalize root").assert_utf8();
  let ctx = root.join("src");
  fs::create_dir(&ctx).expect("create src");
  fs::write(ctx.join("index.js"), "v1").expect("create index.js");

  let missing = InternedPath::from(root.join("absent/deep/x.js"));
  let ctx_path = InternedPath::from(ctx.clone());

  let watcher = FsWatcher::new(
    FsWatcherOptions {
      aggregate_timeout: Some(20),
      ..Default::default()
    },
    Default::default(),
  );

  // Cycle 1: subscribe to existing `src` directory and a deep missing path under `root`.
  let t1 = SystemTime::now();
  let mut rx1 = run_watch(
    &watcher,
    (vec![ctx_path], vec![]),
    (vec![missing.clone()], vec![]),
    t1,
  )
  .await;
  let _ = tokio::time::timeout(Duration::from_millis(200), rx1.recv()).await;

  // Perform and consume a legitimate edit in `src`.
  fs::write(ctx.join("added.js"), "v1").expect("create added.js");
  let got = tokio::time::timeout(Duration::from_secs(3), rx1.recv())
    .await
    .expect("legitimate change must arrive");
  assert!(got.is_some());
  watcher.pause().expect("pause");
  let _ = watcher.take_aggregated();

  // Cycle 2: nothing changes on disk; simply drop the unneeded missing dependency.
  let mut rx2 = run_watch(
    &watcher,
    (vec![], vec![]),
    (vec![], vec![missing]),
    SystemTime::now(),
  )
  .await;
  match tokio::time::timeout(Duration::from_millis(400), rx2.recv()).await {
    Err(_) | Ok(None) => println!("NONE"),
    Ok(Some(changed)) => {
      let mut paths: Vec<_> = changed.into_iter().collect();
      paths.sort();
      println!("SPURIOUS: {}", paths.join(","));
    }
  }

  let _ = watcher.close().await;
}
