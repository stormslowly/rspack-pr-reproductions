use std::{
  fs,
  os::unix::fs::symlink,
  sync::{Arc, Mutex},
  time::{Duration, SystemTime, UNIX_EPOCH},
};

use rspack_paths::{AssertUtf8, InternedPath};
use rspack_util::fx_hash::FxHashSet;
use rspack_watcher::{
  EventAggregateHandler, EventHandler, FsWatcher, FsWatcherOptions, TimeInfoEntry,
};

#[derive(Clone, Default)]
struct Recorder(Arc<Mutex<FxHashSet<String>>>);

impl EventHandler for Recorder {}

impl EventAggregateHandler for Recorder {
  fn on_event_handle(&self, changed: FxHashSet<String>, _: FxHashSet<String>) {
    self.0.lock().unwrap().extend(changed);
  }

  fn on_error(&self, error: rspack_error::Error) {
    panic!("{error}");
  }
}

impl Recorder {
  async fn take(&self) -> FxHashSet<String> {
    tokio::time::sleep(Duration::from_millis(500)).await;
    std::mem::take(&mut *self.0.lock().unwrap())
  }
}

fn dir_safe_time(watcher: &FsWatcher, dir: &str) -> u64 {
  let (_, dirs) = watcher.collect_time_info_entries();
  dirs
    .into_iter()
    .find_map(|(name, entry)| match entry {
      TimeInfoEntry::OnlySafeTimeEntry { safe_time } if name == dir => Some(safe_time),
      _ => None,
    })
    .unwrap_or(0)
}

#[tokio::main(flavor = "current_thread")]
async fn main() {
  let watch_file = std::env::args().any(|arg| arg == "--watch-file");
  let tmp = tempfile::tempdir().unwrap();
  let root = tmp.path().canonicalize().unwrap().assert_utf8();
  let ctx = root.join("ctx");
  let outside = root.join("outside");
  let real = outside.join("real.js");
  let link = ctx.join("link.js");
  fs::create_dir(&ctx).unwrap();
  fs::create_dir(&outside).unwrap();

  let old = UNIX_EPOCH + Duration::from_secs(1_600_000_000);
  fs::write(&real, "export const v = 1;\n").unwrap();
  fs::File::options()
    .write(true)
    .open(&real)
    .unwrap()
    .set_modified(old)
    .unwrap();
  symlink(&real, &link).unwrap();
  // Age the symlink past default fs_accuracy (2000 ms) like an existing project file.
  tokio::time::sleep(Duration::from_millis(2200)).await;

  let watcher = FsWatcher::new(
    FsWatcherOptions {
      follow_symlinks: true,
      aggregate_timeout: Some(40),
      ..Default::default()
    },
    Default::default(),
  );
  let recorder = Recorder::default();
  let added_files: Vec<InternedPath> = if watch_file {
    vec![InternedPath::from(link.as_path())]
  } else {
    Vec::new()
  };
  watcher
    .watch(
      (added_files.into_iter(), std::iter::empty()),
      (
        std::iter::once(InternedPath::from(ctx.as_path())),
        std::iter::empty(),
      ),
      (std::iter::empty(), std::iter::empty()),
      SystemTime::now(),
      Box::new(recorder.clone()),
      Box::new(recorder.clone()),
    )
    .await;
  recorder.take().await;

  let before_safe = dir_safe_time(&watcher, ctx.as_str());
  fs::write(&real, "export const v = 2;\n").unwrap();
  let changed = recorder.take().await;
  let after_safe = dir_safe_time(&watcher, ctx.as_str());
  let has_ctx = changed.contains(ctx.as_str());
  let has_link = changed.contains(link.as_str());
  let safe_advanced = after_safe > before_safe;
  watcher.close().await.unwrap();
  println!(
    "watch_file={watch_file} has_ctx={has_ctx} has_link={has_link} safe_advanced={safe_advanced}"
  );
}
