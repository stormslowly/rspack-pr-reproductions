use std::{fs, iter, path::Path, time::{Duration, SystemTime}};
use rspack_paths::{AssertUtf8, InternedPath};
use rspack_util::fx_hash::FxHashSet;
use rspack_watcher::{EventAggregateHandler, EventHandler, FsWatcher, FsWatcherOptions};
use tokio::sync::mpsc;

struct Report(mpsc::UnboundedSender<FxHashSet<String>>);

impl EventHandler for Report {}
impl EventAggregateHandler for Report {
  fn on_event_handle(&self, changed: FxHashSet<String>, _: FxHashSet<String>) {
    self.0.send(changed).unwrap();
  }
  fn on_error(&self, error: rspack_error::Error) {
    panic!("watch failed: {error}");
  }
}

#[tokio::main(flavor = "current_thread")]
async fn main() {
  let root = std::env::args().nth(1).expect("fixture root");
  let project = Path::new(&root).join("project");
  fs::create_dir(&project).unwrap();
  for index in 0..128 {
    fs::create_dir(project.join(format!("existing-{index}"))).unwrap();
  }
  let marker = InternedPath::from(Path::new(&root).join("marker.js").assert_utf8());
  let watcher = FsWatcher::new(FsWatcherOptions {
    aggregate_timeout: Some(5), ..Default::default()
  }, Default::default());

  let (tx, mut rx) = mpsc::unbounded_channel();
  for (round, count) in [1, 32].into_iter().enumerate() {
    let missing = (0..count).map(|i| {
      InternedPath::from(project.join(format!("missing-{round}-{i}/entry.js")).assert_utf8())
    });
    let added_files = (round == 0).then(|| marker.clone()).into_iter();
    watcher.watch((added_files, iter::empty()), (iter::empty(), iter::empty()),
      (missing, iter::empty()), SystemTime::now(), Box::new(Report(tx.clone())),
      Box::new(Report(tx.clone()))).await;
  }

  fs::write(&marker, "changed").unwrap();
  tokio::time::timeout(Duration::from_secs(90), async {
    while let Some(batch) = rx.recv().await {
      if batch.contains(marker.as_str()) { return; }
    }
    panic!("watcher closed before marker arrived");
  }).await.expect("deliver marker after registration");
  watcher.close().await.unwrap();
}
