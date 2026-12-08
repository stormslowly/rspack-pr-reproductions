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

type Batch = (FxHashSet<String>, FxHashSet<String>);
struct Changes(mpsc::UnboundedSender<Batch>);
impl EventAggregateHandler for Changes {
  fn on_event_handle(&self, changed: FxHashSet<String>, removed: FxHashSet<String>) {
    self.0.send((changed, removed)).unwrap();
  }
}
struct Raw;
impl EventHandler for Raw {}

async fn reported(rx: &mut mpsc::UnboundedReceiver<Batch>, name: &str, removal: bool) -> bool {
  tokio::time::timeout(Duration::from_secs(2), async {
    while let Some((changed, removed)) = rx.recv().await {
      if (if removal { &removed } else { &changed }).contains(name) {
        return true;
      }
    }
    false
  })
  .await
  .unwrap_or(false)
}

#[tokio::test]
async fn inaccessible_parent_segment() {
  let temp = tempfile::tempdir().unwrap();
  let root = temp.path().canonicalize().unwrap();
  let context = root.join("context");
  let views = root.join("views");
  fs::create_dir(&views).unwrap();
  let entry = views.join("entry.js");
  fs::write(&entry, "v1").unwrap();
  let staging = root.join("staging");
  fs::create_dir(&staging).unwrap();
  symlink("staging/../views", &context).unwrap();
  assert_eq!(fs::canonicalize(&context).unwrap(), views);
  tokio::time::sleep(Duration::from_millis(2200)).await;
  let start = SystemTime::now();
  fs::remove_dir(&staging).unwrap();
  assert_eq!(
    fs::canonicalize(&context).unwrap_err().kind(),
    std::io::ErrorKind::NotFound
  );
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
      start,
      Box::new(Changes(tx)),
      Box::new(Raw),
    )
    .await;
  let removed = reported(&mut rx, context.to_str().unwrap(), true).await;
  while rx.try_recv().is_ok() {}
  fs::write(&entry, "v2").unwrap();
  let decoy = reported(&mut rx, context.to_str().unwrap(), false).await;
  assert!(!context.exists());
  println!("observed removed={removed} decoy={decoy}");
  watcher.close().await.unwrap();
}
