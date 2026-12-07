use rspack_paths::InternedPath;
use rspack_util::fx_hash::FxHashSet;
use rspack_watcher::{
  EventAggregateHandler, EventHandler, FsEventKind, FsWatcher, FsWatcherIgnored, FsWatcherOptions,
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
fn watcher() -> FsWatcher {
  FsWatcher::new(
    FsWatcherOptions {
      follow_symlinks: true,
      aggregate_timeout: Some(30),
      ..Default::default()
    },
    FsWatcherIgnored::None,
  )
}

async fn collect(rx: &mut mpsc::UnboundedReceiver<Batch>, name: &str) -> bool {
  tokio::time::timeout(Duration::from_secs(2), async {
    while let Some((changes, removals)) = rx.recv().await {
      if changes.contains(name) || removals.contains(name) {
        return true;
      }
    }
    false
  })
  .await
  .unwrap_or(false)
}

#[tokio::test]
async fn virtual_module_event() {
  let tmp = tempfile::tempdir().unwrap();
  let root = tmp.path().canonicalize().unwrap();
  let physical = root.join("package");
  let linked = root.join("linked-package");
  fs::create_dir(&physical).unwrap();
  symlink(&physical, &linked).unwrap();
  let logical = linked.join("virtual.js");
  let target = physical.join("virtual.js");
  assert!(!logical.exists());
  tokio::time::sleep(Duration::from_millis(2200)).await;
  let w = watcher();
  let (tx, mut rx) = mpsc::unbounded_channel();
  w.watch(
    (
      iter::once(InternedPath::from(logical.clone())),
      iter::empty(),
    ),
    (iter::empty(), iter::empty()),
    (iter::empty(), iter::empty()),
    SystemTime::now(),
    Box::new(Changes(tx)),
    Box::new(Raw),
  )
  .await;
  tokio::time::sleep(Duration::from_millis(300)).await;
  while rx.try_recv().is_ok() {}
  w.trigger_event(&InternedPath::from(logical.clone()), FsEventKind::Change);
  let logical_reported = collect(&mut rx, logical.to_str().unwrap()).await;
  w.trigger_event(&InternedPath::from(target), FsEventKind::Change);
  let physical_reported = collect(&mut rx, logical.to_str().unwrap()).await;
  println!("observed logical={logical_reported} physical={physical_reported}");
  w.close().await.unwrap();
}
