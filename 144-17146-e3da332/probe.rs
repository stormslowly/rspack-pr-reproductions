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

async fn register(
  watcher: &FsWatcher,
  added: Option<InternedPath>,
) -> mpsc::UnboundedReceiver<FxHashSet<String>> {
  let (tx, rx) = mpsc::unbounded_channel();
  watcher
    .watch(
      (added.into_iter(), iter::empty()),
      (iter::empty(), iter::empty()),
      (iter::empty(), iter::empty()),
      SystemTime::now(),
      Box::new(Changes(tx)),
      Box::new(Raw),
    )
    .await;
  rx
}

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

#[tokio::test]
async fn retarget_file() {
  let tmp = tempfile::tempdir().unwrap();
  let root = tmp.path().canonicalize().unwrap();
  let old = root.join("old.js");
  let new = root.join("new.js");
  let entry = root.join("entry.js");
  fs::write(&old, "old").unwrap();
  fs::write(&new, "new").unwrap();
  symlink("old.js", &entry).unwrap();
  tokio::time::sleep(Duration::from_millis(2200)).await;
  let retained = watcher();
  let mut first = register(&retained, Some(InternedPath::from(entry.clone()))).await;
  let name = entry.to_str().unwrap();
  symlink("new.js", root.join("temporary")).unwrap();
  fs::rename(root.join("temporary"), &entry).unwrap();
  assert_eq!(entry.canonicalize().unwrap(), new);
  let _ = reported(&mut first, name).await;
  retained.pause().unwrap();
  let mut rx = register(&retained, None).await;
  tokio::time::sleep(Duration::from_millis(2200)).await;
  while rx.try_recv().is_ok() {}
  fs::write(&old, "old target edit").unwrap();
  let old_reported = reported(&mut rx, name).await;
  fs::write(&new, "new target edit").unwrap();
  let new_reported = reported(&mut rx, name).await;
  retained.close().await.unwrap();

  let fresh = watcher();
  let mut rx = register(&fresh, Some(InternedPath::from(entry.clone()))).await;
  tokio::time::sleep(Duration::from_millis(2200)).await;
  while rx.try_recv().is_ok() {}
  fs::write(&new, "fresh watcher control").unwrap();
  let fresh_new = reported(&mut rx, name).await;
  fresh.close().await.unwrap();
  println!("observed old={old_reported} new={new_reported} fresh={fresh_new}");
}
