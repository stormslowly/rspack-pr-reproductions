use std::{
  fs,
  time::{Duration, SystemTime, UNIX_EPOCH},
};

use rspack_paths::{AssertUtf8, InternedPath};
use rspack_util::fx_hash::FxHashSet;
use rspack_watcher::{EventAggregateHandler, EventHandler, FsWatcher, FsWatcherOptions};
use tokio::sync::mpsc;

struct Report(mpsc::UnboundedSender<FxHashSet<String>>);
impl EventAggregateHandler for Report {
  fn on_event_handle(&self, changed: FxHashSet<String>, _: FxHashSet<String>) {
    let _ = self.0.send(changed);
  }
}
impl EventHandler for Report {}

async fn watch(
  watcher: &FsWatcher,
  file: Option<InternedPath>,
  directory: Option<InternedPath>,
  missing: (Vec<InternedPath>, Vec<InternedPath>),
  start_time: SystemTime,
) -> mpsc::UnboundedReceiver<FxHashSet<String>> {
  let (tx, rx) = mpsc::unbounded_channel();
  watcher
    .watch(
      (file.into_iter(), std::iter::empty()),
      (directory.into_iter(), std::iter::empty()),
      (missing.0.into_iter(), missing.1.into_iter()),
      start_time,
      Box::new(Report(tx.clone())),
      Box::new(Report(tx)),
    )
    .await;
  rx
}

async fn until_reported(
  rx: &mut mpsc::UnboundedReceiver<FxHashSet<String>>,
  expected: &InternedPath,
) -> FxHashSet<String> {
  tokio::time::timeout(Duration::from_secs(5), async {
    let mut changes = FxHashSet::default();
    while !changes.contains(expected.as_str()) {
      changes.extend(rx.recv().await.expect("watch cycle active"));
    }
    changes
  })
  .await
  .expect("expected change was not reported")
}

#[tokio::main(flavor = "current_thread")]
async fn main() {
  let dir = std::env::args().nth(1).expect("pass temp dir");
  let root = std::path::PathBuf::from(dir)
    .canonicalize()
    .expect("canonicalize")
    .assert_utf8();
  let project = root.join("project");
  let src = InternedPath::from(project.join("src"));
  let sub = InternedPath::from(src.join("sub"));
  let file_a = InternedPath::from(sub.join("a.js"));
  let missing = InternedPath::from(project.join("absent/deep/x.js"));
  let control = root.join("control");
  let marker = InternedPath::from(control.join("marker"));

  fs::create_dir_all(&sub).unwrap();
  fs::create_dir(&control).unwrap();
  fs::File::create(&marker)
    .unwrap()
    .set_modified(UNIX_EPOCH)
    .unwrap();
  fs::write(&file_a, "v1").unwrap();
  fs::File::open(&file_a)
    .unwrap()
    .set_modified(UNIX_EPOCH)
    .unwrap();
  fs::File::open(&sub)
    .unwrap()
    .set_modified(UNIX_EPOCH)
    .unwrap();
  fs::File::open(&src)
    .unwrap()
    .set_modified(UNIX_EPOCH)
    .unwrap();

  let watcher = FsWatcher::new(
    FsWatcherOptions {
      aggregate_timeout: Some(10),
      ..Default::default()
    },
    Default::default(),
  );

  // Let `sub`'s birthtime fall strictly before cycle 2's start_time, as on any pre-existing directory.
  tokio::time::sleep(Duration::from_millis(1200)).await;
  let cycle2_start_time = SystemTime::now();
  tokio::time::sleep(Duration::from_millis(1200)).await;

  let mut first = watch(
    &watcher,
    Some(marker.clone()),
    Some(sub.clone()),
    (vec![missing.clone()], vec![]),
    cycle2_start_time - Duration::from_secs(10),
  )
  .await;

  // Edit `sub/a.js` after cycle2_start_time while `sub` is already watched and `src` is not yet watched.
  fs::write(&file_a, "v2").unwrap();
  until_reported(&mut first, &sub).await;
  watcher.pause().unwrap();
  watcher.take_aggregated();

  // Add `src` (with start_time before the edit) in the same cycle that withdraws `missing`.
  let mut second = watch(
    &watcher,
    None,
    Some(src.clone()),
    (vec![], vec![missing]),
    cycle2_start_time,
  )
  .await;

  fs::write(&marker, "fence").unwrap();
  let changes = until_reported(&mut second, &marker).await;
  if changes.contains(src.as_str()) {
    println!("REPORTED: {}", src.as_str());
  } else {
    println!("MISSED: {}", src.as_str());
  }
  watcher.close().await.unwrap();
}
