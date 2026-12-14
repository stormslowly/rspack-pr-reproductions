use std::{
  fs,
  os::unix::fs::symlink,
  sync::{Arc, Mutex},
  time::{Duration, SystemTime},
};

use rspack_paths::{AssertUtf8, InternedPath};
use rspack_util::fx_hash::FxHashSet;
use rspack_watcher::{EventAggregateHandler, EventHandler, FsWatcher, FsWatcherOptions};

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
  async fn take(&self, path: &str) -> bool {
    tokio::time::sleep(Duration::from_millis(600)).await;
    let mut changed = self.changed.lock().unwrap();
    let seen = changed.contains(path);
    changed.clear();
    seen
  }
}

#[tokio::main(flavor = "current_thread")]
async fn main() {
  let tmp = tempfile::tempdir().unwrap();
  let root = tmp.path().canonicalize().unwrap().assert_utf8();
  let ctx = root.join("src");
  let source = ctx.join("index.js");
  let linux = cfg!(target_os = "linux");
  let dependency = if linux {
    root.join("generated/nested/optional.js")
  } else {
    root.join("feature.js")
  };
  let target = root.join("config.json");
  fs::create_dir(&ctx).unwrap();
  fs::write(&source, "initial").unwrap();
  if !linux {
    fs::write(&dependency, "initial").unwrap();
  }
  fs::write(&target, "{}").unwrap();
  if !std::env::args().any(|arg| arg == "--no-link") {
    symlink(&target, ctx.join("config.json")).unwrap();
  }
  let watcher = FsWatcher::new(
    FsWatcherOptions {
      follow_symlinks: true,
      aggregate_timeout: Some(50),
      ..Default::default()
    },
    Default::default(),
  );
  let recorder = Recorder::default();
  for round in 1..=3 {
    let delta = |active: bool| {
      let path = InternedPath::from(dependency.as_path());
      let added = (active && round != 2).then_some(path.clone());
      let removed = (active && round == 2).then_some(path);
      (added.into_iter(), removed.into_iter())
    };
    let context = (round == 1).then(|| InternedPath::from(ctx.as_path()));
    watcher.watch(
      delta(!linux),
      (context.into_iter(), std::iter::empty()),
      delta(linux),
      SystemTime::now(),
      Box::new(recorder.clone()),
      Box::new(recorder.clone()),
    ).await;
    recorder.take(ctx.as_str()).await;
    if round < 3 {
      fs::write(&source, format!("edit {round}")).unwrap();
      assert!(recorder.take(ctx.as_str()).await, "no context edit in round {round}");
      watcher.pause().unwrap();
    }
  }
  let (probe, expected, control_file, control_path) = if linux {
    for name in ["generated", "generated/nested"] {
      fs::create_dir(root.join(name)).unwrap();
      recorder.take(dependency.as_str()).await;
    }
    (&dependency, &dependency, &source, &ctx)
  } else {
    (&source, &ctx, &dependency, &dependency)
  };
  fs::write(probe, "first").unwrap();
  let first = recorder.take(expected.as_str()).await;
  fs::write(probe, "second").unwrap();
  let second = recorder.take(expected.as_str()).await;
  fs::write(control_file, "control").unwrap();
  let control = recorder.take(control_path.as_str()).await;
  watcher.close().await.unwrap();
  assert!(recorder.errors.lock().unwrap().is_empty());
  println!("first={first} second={second} control={control}");
}
