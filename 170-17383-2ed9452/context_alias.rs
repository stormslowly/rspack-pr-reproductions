use std::{
  fs, os::unix::fs::symlink,
  sync::{Arc, Mutex},
  time::{Duration, SystemTime},
};

use rspack_paths::{AssertUtf8, InternedPath};
use rspack_util::fx_hash::FxHashSet;
use rspack_watcher::{EventAggregateHandler, EventHandler, FsWatcher, FsWatcherOptions};

#[derive(Clone, Default)]
struct Changes(Arc<Mutex<Vec<String>>>);

impl EventAggregateHandler for Changes {
  fn on_event_handle(&self, changed: FxHashSet<String>, _: FxHashSet<String>) {
    self.0.lock().unwrap().extend(changed);
  }

  fn on_error(&self, error: rspack_error::Error) {
    panic!("{error}");
  }
}

impl EventHandler for Changes {}

impl Changes {
  async fn take(&self, ctx: &str) -> bool {
    tokio::time::sleep(Duration::from_millis(500)).await;
    self.0.lock().unwrap().drain(..).any(|p| p == ctx)
  }
}

#[tokio::main(flavor = "current_thread")]
async fn main() {
  let tmp = tempfile::tempdir().unwrap();
  let root = tmp.path().canonicalize().unwrap().assert_utf8();
  let ctx = root.join("ctx");
  let outside = root.join("outside");
  let a = outside.join("a.js");
  let b = outside.join("b.js");
  fs::create_dir(&ctx).unwrap();
  fs::create_dir(&outside).unwrap();
  fs::write(&a, "a").unwrap();
  fs::write(&b, "b").unwrap();
  symlink(&outside, ctx.join("pkg")).unwrap();

  let watcher = FsWatcher::new(
    FsWatcherOptions {
      follow_symlinks: true,
      aggregate_timeout: Some(40),
      ..Default::default()
    },
    Default::default(),
  );
  let changes = Changes::default();
  watcher.watch(
    (std::iter::empty(), std::iter::empty()),
    (std::iter::once(InternedPath::from(ctx.as_path())), std::iter::empty()),
    (std::iter::empty(), std::iter::empty()),
    SystemTime::now(),
    Box::new(changes.clone()),
    Box::new(changes.clone()),
  ).await;
  changes.take(ctx.as_str()).await;

  fs::write(&b, "before").unwrap();
  let before = changes.take(ctx.as_str()).await;
  symlink(&a, ctx.join("entry.js")).unwrap();
  let added = changes.take(ctx.as_str()).await;
  fs::write(&b, "after").unwrap();
  let after = changes.take(ctx.as_str()).await;
  fs::write(&a, "control").unwrap();
  let control = changes.take(ctx.as_str()).await;
  watcher.watch(
    (std::iter::empty(), std::iter::empty()),
    (std::iter::empty(), std::iter::empty()),
    (std::iter::empty(), std::iter::empty()),
    SystemTime::now(),
    Box::new(changes.clone()),
    Box::new(changes.clone()),
  ).await;
  changes.take(ctx.as_str()).await;
  fs::write(&b, "another edit").unwrap();
  let rewatch = changes.take(ctx.as_str()).await;
  watcher.close().await.unwrap();
  println!("before={before} added={added} after={after} control={control} rewatch={rewatch}");
}
