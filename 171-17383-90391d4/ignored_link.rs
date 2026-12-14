use std::{
  fs,
  os::unix::fs::{PermissionsExt, symlink},
  sync::{Arc, Mutex},
  time::{Duration, SystemTime},
};

use rspack_paths::{AssertUtf8, InternedPath};
use rspack_util::fx_hash::FxHashSet;
use rspack_watcher::{
  EventAggregateHandler, EventHandler, FsWatcher, FsWatcherIgnored, FsWatcherOptions,
};

#[derive(Clone, Default)]
struct Recorder {
  changed: Arc<Mutex<FxHashSet<String>>>,
  errors: Arc<Mutex<Vec<String>>>,
}

impl EventHandler for Recorder {}

impl EventAggregateHandler for Recorder {
  fn on_event_handle(&self, changed: FxHashSet<String>, _: FxHashSet<String>) {
    self.changed.lock().unwrap().extend(changed);
  }

  fn on_error(&self, error: rspack_error::Error) {
    self.errors.lock().unwrap().push(error.to_string());
  }
}

impl Recorder {
  async fn take(&self, ctx: &str) -> bool {
    tokio::time::sleep(Duration::from_millis(450)).await;
    self.changed.lock().unwrap().remove(ctx)
  }
}

#[tokio::main(flavor = "current_thread")]
async fn main() {
  let tmp = tempfile::tempdir().unwrap();
  let root = tmp.path().canonicalize().unwrap().assert_utf8();
  let ctx = root.join("ctx");
  let external = root.join("external");
  let target = external.join("config.json");
  let link = ctx.join("config.json");
  let source = ctx.join("index.js");
  fs::create_dir(&ctx).unwrap();
  fs::create_dir(&external).unwrap();
  fs::write(&target, "{}").unwrap();
  fs::write(&source, "initial").unwrap();
  symlink(&target, &link).unwrap();
  if std::env::args().any(|s| s == "--search-only") {
    fs::set_permissions(&external, fs::Permissions::from_mode(0o111)).unwrap();
    assert!(fs::read_dir(&external).is_err(), "run without root privileges");
  }
  assert_eq!(fs::read_to_string(&link).unwrap(), "{}");

  let watcher = FsWatcher::new(
    FsWatcherOptions {
      follow_symlinks: true,
      aggregate_timeout: Some(40),
      ..Default::default()
    },
    FsWatcherIgnored::Path(external.to_string()),
  );
  let recorder = Recorder::default();
  for round in 1..=2 {
    let added = (round == 1).then(|| InternedPath::from(ctx.as_path()));
    watcher.watch(
      (std::iter::empty(), std::iter::empty()),
      (added.into_iter(), std::iter::empty()),
      (std::iter::empty(), std::iter::empty()),
      SystemTime::now(),
      Box::new(recorder.clone()),
      Box::new(recorder.clone()),
    ).await;
    recorder.take(ctx.as_str()).await;
    fs::write(&source, format!("edit {round}")).unwrap();
    let changed = recorder.take(ctx.as_str()).await;
    let errors = recorder.errors.lock().unwrap();
    println!("round={round} changed={changed} errors={}", errors.len());
    for error in errors.iter() {
      eprintln!("{error}");
    }
    if round == 1 {
      watcher.pause().unwrap();
    }
  }
  fs::set_permissions(&external, fs::Permissions::from_mode(0o700)).unwrap();
  watcher.close().await.unwrap();
}
