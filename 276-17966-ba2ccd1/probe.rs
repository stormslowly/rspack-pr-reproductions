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
  let mut dirs: Vec<_> = (0..n).map(|i| format!("pkg/d{i:02}")).collect();
  dirs.push("control".to_string());
  fs::create_dir(root.join("empty")).unwrap();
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
  let saw = |event: &str| rec.1.lock().unwrap().iter().any(|e| e == event);
  let write_control = |phase: &str| {
    fs::write(root.join("control/index.js"), phase).unwrap();
  };
  wait(800).await;
  for i in 0..30 {
    write_control(&format!("warm up {i}"));
    wait(1000).await;
    if saw("agg:/control/index.js") {
      break;
    }
  }
  assert!(saw("agg:/control/index.js"));
  assert!(
    !rec
      .1
      .lock()
      .unwrap()
      .iter()
      .any(|e| e.starts_with("error:"))
  );
  rec.1.lock().unwrap().clear();
  let staged = root.join("staged");
  if std::env::args().nth(2).as_deref() == Some("dir") {
    fs::create_dir(&staged).unwrap();
  } else {
    std::os::unix::fs::symlink(root.join("empty"), &staged).unwrap();
  }
  let swap = std::process::Command::new(std::env::var_os("SWAP_EXE").unwrap())
    .arg(root.join("pkg"))
    .arg(&staged)
    .status()
    .unwrap();
  assert!(swap.success());
  for _ in 0..1200 {
    if (0..n).all(|i| saw(&format!("aggRemove:/pkg/d{i:02}/index.js"))) {
      break;
    }
    wait(50).await;
  }
  for i in 0..30 {
    write_control(&format!("after {i}"));
    wait(1000).await;
    if saw("agg:/control/index.js") {
      break;
    }
  }
  let (snapshot, _) = watcher.collect_time_info_entries();
  let missing = files[..n]
    .iter()
    .filter(|f| {
      snapshot
        .iter()
        .any(|(path, entry)| path == f.as_str() && matches!(entry, TimeInfoEntry::Null))
    })
    .count();
  watcher.close().await.unwrap();
  println!("{missing} {:?}", rec.1.lock().unwrap());
}
