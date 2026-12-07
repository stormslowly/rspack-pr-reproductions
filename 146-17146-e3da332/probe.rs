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

async fn first_removal(shared: bool) -> bool {
  let tmp = tempfile::tempdir().unwrap();
  let root = tmp.path().canonicalize().unwrap();
  let package = root.join("package");
  let alias = root.join("link");
  fs::create_dir(&package).unwrap();
  symlink(&package, &alias).unwrap();
  let ctx = package.join("generated");
  let missing = alias.join("generated");
  fs::create_dir(&ctx).unwrap();
  tokio::time::sleep(Duration::from_millis(2200)).await;
  let start = SystemTime::now();
  fs::remove_dir(&ctx).unwrap();
  let w = watcher();
  let (tx, mut rx) = mpsc::unbounded_channel();
  w.watch(
    (iter::empty(), iter::empty()),
    (iter::once(InternedPath::from(ctx.clone())), iter::empty()),
    (
      shared.then(|| InternedPath::from(missing)).into_iter(),
      iter::empty(),
    ),
    start,
    Box::new(Changes(tx)),
    Box::new(Raw),
  )
  .await;
  let result = tokio::time::timeout(Duration::from_secs(2), async {
    while let Some((_, removed)) = rx.recv().await {
      if removed.contains(ctx.to_str().unwrap()) {
        return true;
      }
    }
    false
  })
  .await
  .unwrap_or(false);
  w.close().await.unwrap();
  result
}
#[tokio::test]
async fn missing_alias_and_directory() {
  let alone = first_removal(false).await;
  let shared = first_removal(true).await;
  println!("observed alone={alone} shared={shared}");
}
