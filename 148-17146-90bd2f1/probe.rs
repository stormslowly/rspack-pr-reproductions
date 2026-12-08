use rspack_paths::InternedPath;
use rspack_util::fx_hash::FxHashSet;
use rspack_watcher::{
  EventAggregateHandler, EventHandler, FsWatcher, FsWatcherIgnored, FsWatcherOptions,
};
use std::{
  fs, iter,
  os::unix::fs::symlink,
  path::Path,
  time::{Duration, Instant, SystemTime},
};

struct NoEvents;
impl EventAggregateHandler for NoEvents {
  fn on_event_handle(&self, _: FxHashSet<String>, _: FxHashSet<String>) {}
}
impl EventHandler for NoEvents {}

async fn update(w: &FsWatcher, add: Vec<InternedPath>, remove: Vec<InternedPath>) -> Duration {
  let start = Instant::now();
  w.watch(
    (add.into_iter(), remove.into_iter()),
    (iter::empty(), iter::empty()),
    (iter::empty(), iter::empty()),
    SystemTime::now(),
    Box::new(NoEvents),
    Box::new(NoEvents),
  )
  .await;
  start.elapsed()
}

async fn measure(dir: &Path, count: usize, mode: &str) {
  let w = FsWatcher::new(
    FsWatcherOptions {
      follow_symlinks: true,
      ..Default::default()
    },
    FsWatcherIgnored::None,
  );
  let files: Vec<_> = (0..count)
    .map(|n| InternedPath::from(dir.join(format!("{n}.js"))))
    .collect();
  let add = update(&w, files.clone(), Vec::new()).await;
  let remove = update(&w, Vec::new(), files).await;
  println!(
    "sample {mode} {count} {} {}",
    add.as_millis(),
    remove.as_millis()
  );
  w.close().await.unwrap();
}

#[tokio::test]
async fn shared_directory_link() {
  let tmp = tempfile::tempdir().unwrap();
  let root = tmp.path().canonicalize().unwrap();
  let real = root.join("package");
  let alias = root.join("workspace-package");
  fs::create_dir(&real).unwrap();
  symlink(&real, &alias).unwrap();
  for n in 0..16384 {
    fs::write(real.join(format!("{n}.js")), "0").unwrap();
  }
  tokio::time::sleep(Duration::from_millis(2200)).await;
  for _ in 0..3 {
    for count in [4096, 8192, 16384] {
      for (mode, dir) in [("direct", &real), ("linked", &alias)] {
        measure(dir, count, mode).await;
      }
    }
  }
}
