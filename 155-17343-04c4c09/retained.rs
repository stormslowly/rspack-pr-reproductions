use rspack_paths::{AssertUtf8, InternedPath};
use rspack_util::fx_hash::FxHashSet;
use rspack_watcher::{EventAggregateHandler, EventHandler, FsWatcher, FsWatcherOptions};
use std::{
  fs,
  os::unix::fs::symlink,
  sync::{Arc, Mutex},
  time::{Duration, SystemTime},
};

#[derive(Default, Clone)]
struct Log(Arc<Mutex<Vec<String>>>);
impl EventHandler for Log {}
impl EventAggregateHandler for Log {
  fn on_event_handle(&self, changed: FxHashSet<String>, _: FxHashSet<String>) {
    self.0.lock().unwrap().extend(changed);
  }
}

async fn subscribe(w: &FsWatcher, log: &Log, added: Vec<InternedPath>) {
  w.watch(
    (added.into_iter(), std::iter::empty()),
    (std::iter::empty(), std::iter::empty()),
    (std::iter::empty(), std::iter::empty()),
    SystemTime::now(),
    Box::new(log.clone()),
    Box::new(log.clone()),
  )
  .await;
  tokio::time::sleep(Duration::from_millis(250)).await;
  log.0.lock().unwrap().clear();
}

#[tokio::test]
async fn retained() {
  let tmp = tempfile::tempdir().unwrap();
  let root = tmp.path().canonicalize().unwrap().assert_utf8();
  for dir in ["a", "b"] {
    fs::create_dir(root.join(dir)).unwrap();
    fs::write(root.join(dir).join("index.js"), "initial").unwrap();
  }
  let real = root.join("a/keep.js");
  fs::write(&real, "initial").unwrap();
  let link = root.join("link");
  symlink(root.join("a"), &link).unwrap();
  let w = FsWatcher::new(
    FsWatcherOptions {
      aggregate_timeout: Some(30),
      ..Default::default()
    },
    Default::default(),
  );
  let log = Log::default();
  subscribe(&w, &log, vec![link.join("index.js").into()]).await;
  subscribe(&w, &log, vec![real.clone().into()]).await;
  for phase in ["before", "after"] {
    if phase == "after" {
      symlink(root.join("b"), root.join("next")).unwrap();
      fs::rename(root.join("next"), &link).unwrap();
      subscribe(&w, &log, vec![]).await;
    }
    fs::write(&real, phase).unwrap();
    for _ in 0..100 {
      if log.0.lock().unwrap().iter().any(|s| s == real.as_str()) {
        break;
      }
      tokio::time::sleep(Duration::from_millis(30)).await;
    }
    let seen = log.0.lock().unwrap().iter().any(|s| s == real.as_str());
    println!("keep.js {phase}={seen}");
    if phase == "before" {
      assert!(seen);
    }
  }
  w.close().await.unwrap();
}
