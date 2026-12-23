//! macOS: files created in already-watched context directories while a
//! `watch()` call grows the plan past the FSEvents watch limit must all show
//! up in `collect_time_info_entries`.
use std::{
  fs,
  sync::{
    Arc, Mutex,
    atomic::{AtomicBool, Ordering},
  },
  time::{Duration, SystemTime},
};

use rspack_paths::{AssertUtf8, InternedPath, Utf8PathBuf};
use rspack_util::fx_hash::FxHashSet;
use rspack_watcher::{
  EventAggregateHandler, EventHandler, FsWatcher, FsWatcherIgnored, FsWatcherOptions,
};

#[derive(Clone, Default)]
struct Recorder(Arc<Mutex<Vec<String>>>);

impl EventAggregateHandler for Recorder {
  fn on_event_handle(&self, changed: FxHashSet<String>, deleted: FxHashSet<String>) {
    let mut log = self.0.lock().unwrap();
    log.extend(changed);
    log.extend(deleted);
  }
}

impl EventHandler for Recorder {
  fn on_change(&self, changed_file: String) -> rspack_error::Result<()> {
    self.0.lock().unwrap().push(changed_file);
    Ok(())
  }
}

fn env_usize(name: &str, default: usize) -> usize {
  std::env::var(name)
    .ok()
    .and_then(|v| v.parse().ok())
    .unwrap_or(default)
}

fn to_iter(items: &[Utf8PathBuf]) -> std::vec::IntoIter<InternedPath> {
  items
    .iter()
    .map(|p| InternedPath::from(p.as_path()))
    .collect::<Vec<_>>()
    .into_iter()
}

/// Returns how many of the files created during the transition are missing
/// from the watcher's file time info.
async fn trial(initial_dirs: usize, added_dirs: usize) -> (usize, usize) {
  let temp = tempfile::TempDir::new().unwrap();
  let root: Utf8PathBuf = temp.path().canonicalize().unwrap().assert_utf8();
  let project = root.join("p");
  let total = initial_dirs + added_dirs;
  let mut dirs = Vec::new();
  for i in 0..total {
    let dir = project.join(format!("d{i}"));
    fs::create_dir_all(&dir).unwrap();
    fs::write(dir.join("seed.txt"), "seed").unwrap();
    dirs.push(dir);
  }
  tokio::time::sleep(Duration::from_millis(200)).await;

  let watcher = FsWatcher::new(
    FsWatcherOptions {
      follow_symlinks: false,
      poll_interval: None,
      aggregate_timeout: Some(50),
    },
    FsWatcherIgnored::None,
  );
  let recorder = Recorder::default();
  let empty: Vec<Utf8PathBuf> = Vec::new();

  watcher
    .watch(
      (to_iter(&empty), to_iter(&empty)),
      (to_iter(&dirs[..initial_dirs]), to_iter(&empty)),
      (to_iter(&empty), to_iter(&empty)),
      SystemTime::now(),
      Box::new(recorder.clone()),
      Box::new(recorder.clone()),
    )
    .await;
  tokio::time::sleep(Duration::from_millis(500)).await;

  // Keep creating files in the already-watched directories while the next
  // watch() call adds directories (what a rebuild does with new dependencies).
  let stop = Arc::new(AtomicBool::new(false));
  let created = Arc::new(Mutex::new(Vec::<Utf8PathBuf>::new()));
  let writer = {
    let stop = Arc::clone(&stop);
    let created = Arc::clone(&created);
    let watched: Vec<Utf8PathBuf> = dirs[..initial_dirs].to_vec();
    std::thread::spawn(move || {
      let mut n = 0usize;
      while !stop.load(Ordering::SeqCst) {
        let file = watched[n % watched.len()].join(format!("new-{n}.txt"));
        fs::write(&file, "x").unwrap();
        created.lock().unwrap().push(file);
        n += 1;
        std::thread::sleep(Duration::from_micros(300));
      }
    })
  };
  tokio::time::sleep(Duration::from_millis(20)).await;
  watcher
    .watch(
      (to_iter(&empty), to_iter(&empty)),
      (to_iter(&dirs[initial_dirs..]), to_iter(&empty)),
      (to_iter(&empty), to_iter(&empty)),
      SystemTime::now(),
      Box::new(recorder.clone()),
      Box::new(recorder.clone()),
    )
    .await;
  tokio::time::sleep(Duration::from_millis(30)).await;
  stop.store(true, Ordering::SeqCst);
  writer.join().unwrap();

  tokio::time::sleep(Duration::from_millis(1500)).await;
  let (file_times, _) = watcher.collect_time_info_entries();
  let known: FxHashSet<&str> = file_times.iter().map(|(p, _)| p.as_str()).collect();
  let created = created.lock().unwrap();
  let missing = created
    .iter()
    .filter(|f| !known.contains(f.as_str()))
    .count();
  if std::env::var("VERBOSE").is_ok() {
    for f in created.iter().filter(|f| !known.contains(f.as_str())).take(3) {
      println!("  missing {f}");
    }
  }
  let _ = watcher.close().await;
  (missing, created.len())
}

#[tokio::main(flavor = "multi_thread")]
async fn main() {
  let trials = env_usize("TRIALS", 10);
  let initial = env_usize("INITIAL_DIRS", 19);
  let added = env_usize("ADDED_DIRS", 2);
  let mut trials_with_loss = 0;
  let mut total_missing = 0;
  let mut total_created = 0;
  for _ in 0..trials {
    let (missing, created) = trial(initial, added).await;
    println!("trial: missing {missing}/{created}");
    if missing > 0 {
      trials_with_loss += 1;
    }
    total_missing += missing;
    total_created += created;
  }
  println!(
    "RESULT initial={initial} added={added} trials={trials} trials_with_loss={trials_with_loss} missing={total_missing}/{total_created}"
  );
}
