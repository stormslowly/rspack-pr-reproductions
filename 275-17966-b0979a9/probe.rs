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
  for name in ["target", "pkg"] {
    for i in 0..n {
      dirs.push(format!("group/{name}/{name}_{i:02}"));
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
  let target = root.join("group/target/target_00/index.js");
  let saw = |event: &str| rec.1.lock().unwrap().iter().any(|e| e == event);
  for i in 0..30 {
    fs::write(&target, format!("warm up {i}")).unwrap();
    wait(1000).await;
    if saw("agg:/group/target/target_00/index.js") {
      break;
    }
  }
  assert!(saw("agg:/group/target/target_00/index.js"));
  let initial = snapshot();
  println!("warm {:?}", rec.1.lock().unwrap());
  rec.1.lock().unwrap().clear();
  std::os::unix::fs::symlink(root.join("group/target"), root.join("staged")).unwrap();
  let swap = std::process::Command::new(std::env::var_os("SWAP_EXE").unwrap())
    .arg(root.join("group/pkg"))
    .arg(root.join("staged"))
    .status()
    .unwrap();
  assert!(swap.success());
  for _ in 0..1200 {
    if saw("aggRemove:/group/pkg/pkg_00/index.js") {
      break;
    }
    wait(50).await;
  }
  wait(1000).await;
  assert!(files[0].as_path().exists());
  let before = snapshot();
  println!("replace {:?} {} {}", rec.1.lock().unwrap(), initial, before);
  rec.1.lock().unwrap().clear();
  fs::write(&target, "new").unwrap();
  wait(2000).await;
  fs::write(&target, "second edit").unwrap();
  let control = format!("agg:/group/top_{:02}/index.js", n - 1);
  for i in 0..30 {
    fs::write(files.last().unwrap().as_str(), format!("control {i}")).unwrap();
    wait(1000).await;
    if saw(&control) {
      break;
    }
  }
  wait(3000).await;
  assert_eq!(fs::read_to_string(&target).unwrap(), "second edit");
  let after = snapshot();
  println!("edit {:?} {} {}", rec.1.lock().unwrap(), before, after);
  watcher.close().await.unwrap();
}
