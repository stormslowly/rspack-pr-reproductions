use rspack_paths::InternedPath;
use rspack_util::fx_hash::FxHashSet;
use rspack_watcher::{
  EventAggregateHandler, EventHandler, FsWatcher, FsWatcherIgnored, FsWatcherOptions,
};
use std::{
  fs, iter,
  os::unix::fs::symlink,
  time::{Duration, SystemTime},
};
use tokio::sync::mpsc;

struct Changes(mpsc::UnboundedSender<FxHashSet<String>>);
impl EventAggregateHandler for Changes {
  fn on_event_handle(&self, changed: FxHashSet<String>, _: FxHashSet<String>) {
    self.0.send(changed).unwrap();
  }
}
struct Raw;
impl EventHandler for Raw {}

async fn reported(rx: &mut mpsc::UnboundedReceiver<FxHashSet<String>>, name: &str) -> bool {
  tokio::time::timeout(Duration::from_secs(2), async {
    while let Some(changes) = rx.recv().await {
      if changes.contains(name) {
        return true;
      }
    }
    false
  })
  .await
  .unwrap_or(false)
}

#[tokio::test]
async fn watch_top_level_context() {
  let temp = tempfile::tempdir().unwrap();
  let root = temp.path().canonicalize().unwrap();
  fs::create_dir_all(root.join("real/deep")).unwrap();
  fs::create_dir_all(root.join("real/views")).unwrap();
  fs::create_dir(root.join("views")).unwrap();
  let real = root.join("real/views/entry.js");
  let decoy = root.join("views/entry.js");
  fs::write(&real, "real").unwrap();
  fs::write(&decoy, "decoy").unwrap();
  symlink("real/deep", root.join("via")).unwrap();
  let context = root.join("context");
  symlink("via/../views", &context).unwrap();
  assert_eq!(context.canonicalize().unwrap(), root.join("real/views"));
  tokio::time::sleep(Duration::from_millis(2200)).await;
  let (tx, mut rx) = mpsc::unbounded_channel();
  let watcher = FsWatcher::new(
    FsWatcherOptions {
      follow_symlinks: true,
      aggregate_timeout: Some(30),
      ..Default::default()
    },
    FsWatcherIgnored::None,
  );
  watcher
    .watch(
      (iter::empty(), iter::empty()),
      (
        iter::once(InternedPath::from(context.clone())),
        iter::empty(),
      ),
      (iter::empty(), iter::empty()),
      SystemTime::now(),
      Box::new(Changes(tx)),
      Box::new(Raw),
    )
    .await;
  let deadline = tokio::time::Instant::now() + Duration::from_secs(10);
  while !watcher
    .collect_time_info_entries()
    .0
    .iter()
    .any(|(k, _)| k.ends_with("/entry.js"))
  {
    assert!(
      tokio::time::Instant::now() < deadline,
      "initial scan did not finish"
    );
    tokio::time::sleep(Duration::from_millis(25)).await;
  }
  tokio::time::sleep(Duration::from_millis(150)).await;
  while rx.try_recv().is_ok() {}
  let name = context.to_str().unwrap();
  fs::write(&real, "real edit").unwrap();
  let real_reported = reported(&mut rx, name).await;
  fs::write(&decoy, "unrelated edit").unwrap();
  let decoy_reported = reported(&mut rx, name).await;
  println!("observed real={real_reported} decoy={decoy_reported}");
  watcher.close().await.unwrap();
}
