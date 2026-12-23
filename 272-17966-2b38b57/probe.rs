use rspack_paths::{AssertUtf8, InternedPath, Utf8PathBuf};
use rspack_util::fx_hash::FxHashSet;
use rspack_watcher::{
  EventAggregateHandler, EventHandler, FsWatcher, FsWatcherIgnored, FsWatcherOptions, TimeInfoEntry,
};
use std::{
  fs,
  sync::{Arc, Mutex},
  time::{Duration, SystemTime},
};

#[derive(Clone)]
struct Recorder(Utf8PathBuf, Arc<Mutex<Vec<String>>>);

impl Recorder {
  fn push(&self, kind: &str, file: String) {
    let name = file.strip_prefix(self.0.as_str()).unwrap();
    self.1.lock().unwrap().push(format!("{kind}:{name}"));
  }
}

impl EventAggregateHandler for Recorder {
  fn on_event_handle(&self, changed: FxHashSet<String>, deleted: FxHashSet<String>) {
    for p in changed {
      self.push("agg", p);
    }
    for p in deleted {
      self.push("aggRemove", p);
    }
  }
  fn on_error(&self, err: rspack_error::Error) {
    self.1.lock().unwrap().push(format!("error:{err}"));
  }
}
impl EventHandler for Recorder {
  fn on_change(&self, file: String) -> rspack_error::Result<()> {
    self.push("change", file);
    Ok(())
  }
  fn on_delete(&self, file: String) -> rspack_error::Result<()> {
    self.push("remove", file);
    Ok(())
  }
}
async fn wait(ms: u64) {
  tokio::time::sleep(Duration::from_millis(ms)).await;
}

#[tokio::main]
async fn main() {
  let temp = tempfile::tempdir().unwrap();
  let root = temp.path().canonicalize().unwrap().assert_utf8();
  let mut files = Vec::new();
  let n: usize = std::env::args().nth(1).unwrap().parse().unwrap();
  let mut dirs = Vec::new();
  for name in ["mid_a", "mid_b"] {
    for i in 0..n {
      dirs.push(format!("group/{name}/sub_{i:02}"));
    }
  }
  for i in 0..n {
    dirs.push(format!("group/top_{i:02}"));
  }
  for dir in dirs {
    let d = root.join(dir);
    fs::create_dir_all(&d).unwrap();
    let file = d.join("index.js");
    fs::write(&file, "old").unwrap();
    fs::File::open(&file)
      .unwrap()
      .set_modified(SystemTime::now() - Duration::from_secs(60))
      .unwrap();
    files.push(InternedPath::from(&file));
  }
  let rec = Recorder(root.clone(), Arc::default());
  let watcher = FsWatcher::new(
    FsWatcherOptions {
      aggregate_timeout: Some(50),
      ..Default::default()
    },
    FsWatcherIgnored::None,
  );
  watcher
    .watch(
      (files.iter().cloned(), std::iter::empty()),
      (std::iter::empty(), std::iter::empty()),
      (std::iter::empty(), std::iter::empty()),
      SystemTime::now(),
      Box::new(rec.clone()),
      Box::new(rec.clone()),
    )
    .await;
  let snapshot = || {
    watcher
      .collect_time_info_entries()
      .0
      .into_iter()
      .find_map(|(p, v)| match v {
        TimeInfoEntry::Entry { timestamp, .. } if p == files[0].as_str() => Some(timestamp),
        _ => None,
      })
      .unwrap()
  };
  wait(800).await;
  let initial = snapshot();
  rec.1.lock().unwrap().clear();
  fs::rename(root.join("group/mid_a"), root.join("group/MID_A")).unwrap();
  wait(1000).await;
  assert!(files[0].as_path().exists());
  let before = snapshot();
  println!("rename {:?} {} {}", rec.1.lock().unwrap(), initial, before);
  rec.1.lock().unwrap().clear();
  fs::write(root.join("group/MID_A/sub_00/index.js"), "new").unwrap();
  wait(500).await;
  fs::write(files.last().unwrap().as_str(), "control").unwrap();
  wait(1500).await;
  let after = snapshot();
  println!("edit {:?} {} {}", rec.1.lock().unwrap(), before, after);
  watcher.close().await.unwrap();
}
