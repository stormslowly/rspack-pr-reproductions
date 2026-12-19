use rspack_paths::InternedPath;
use rspack_util::fx_hash::FxHashSet;
use rspack_watcher::{
  EventAggregateHandler, EventHandler, FsWatcher, FsWatcherIgnored, TimeInfoEntry,
};
use std::{
  fs,
  io::ErrorKind,
  iter::{empty, once},
  os::unix::fs::PermissionsExt,
  path::Path,
  sync::mpsc,
  time::{Duration, Instant, SystemTime},
};

#[derive(Clone)]
struct Capture(mpsc::Sender<(&'static str, String)>);

impl EventAggregateHandler for Capture {
  fn on_event_handle(&self, changed: FxHashSet<String>, deleted: FxHashSet<String>) {
    for p in changed {
      self.0.send(("changed", p)).unwrap();
    }
    for p in deleted {
      self.0.send(("deleted", p)).unwrap();
    }
  }
  fn on_error(&self, err: rspack_error::Error) {
    self.0.send(("error", err.to_string())).unwrap();
  }
}

impl EventHandler for Capture {
  fn on_change(&self, path: String) -> rspack_error::Result<()> {
    self.0.send(("change", path)).unwrap();
    Ok(())
  }
  fn on_delete(&self, path: String) -> rspack_error::Result<()> {
    self.0.send(("remove", path)).unwrap();
    Ok(())
  }
}

fn intern(p: &Path) -> InternedPath {
  InternedPath::from(p.to_str().unwrap())
}

#[tokio::main(flavor = "current_thread")]
async fn main() {
  let tmp = tempfile::tempdir().unwrap();
  let parent = tmp.path().join("build");
  let context = parent.join("generated");
  let before = context.join("before.js");
  let after = context.join("after.js");
  let moved = tmp.path().join("moved");
  let ready = tmp.path().join("ready");
  let done = tmp.path().join("done");
  let stage = tmp.path().join("stage");
  fs::create_dir_all(stage.join("generated")).unwrap();
  fs::create_dir(&parent).unwrap();
  fs::write(stage.join("generated/before.js"), "existing").unwrap();
  fs::set_permissions(&stage, fs::Permissions::from_mode(0o600)).unwrap();

  let (tx, rx) = mpsc::channel();
  let capture = Capture(tx);
  let watcher = FsWatcher::new(Default::default(), FsWatcherIgnored::None);
  watcher
    .watch(
      (empty(), empty()),
      (once(intern(&context)), empty()),
      (
        [intern(&ready), intern(&done), intern(&moved)].into_iter(),
        empty(),
      ),
      SystemTime::now(),
      Box::new(capture.clone()),
      Box::new(capture),
    )
    .await;
  let mut events = vec![];
  // Let the initial missing context settle before replacing its parent.
  let deadline = Instant::now() + Duration::from_secs(5);
  loop {
    let (kind, path) = rx
      .recv_timeout(deadline.saturating_duration_since(Instant::now()))
      .unwrap();
    assert_ne!(kind, "error", "{path}");
    if kind == "deleted" && Path::new(&path) == context {
      break;
    }
  }
  let mut wait_for = |marker: &Path| {
    fs::write(marker, "x").unwrap();
    let deadline = Instant::now() + Duration::from_secs(5);
    loop {
      let (kind, path) = rx
        .recv_timeout(deadline.saturating_duration_since(Instant::now()))
        .unwrap();
      assert_ne!(kind, "error", "{path}");
      let seen = kind == "change" && Path::new(&path) == marker;
      events.push((kind, path));
      if seen {
        break;
      }
    }
  };
  fs::rename(&stage, &parent).unwrap();
  wait_for(&moved);
  assert_eq!(
    fs::read_dir(&context).unwrap_err().kind(),
    ErrorKind::PermissionDenied
  );
  fs::set_permissions(&parent, fs::Permissions::from_mode(0o700)).unwrap();
  wait_for(&ready);
  fs::write(&after, "new").unwrap();
  wait_for(&done);
  std::thread::sleep(Duration::from_secs(1));
  assert!(before.is_file() && after.is_file());
  let (files, _) = watcher.collect_time_info_entries();
  watcher.close().await.unwrap();
  events.extend(rx.try_iter());
  assert!(events.iter().all(|(kind, _)| *kind != "error"));
  for file in [&before, &after] {
    let raw = events
      .iter()
      .any(|(k, p)| *k == "change" && Path::new(p) == file);
    let time = files
      .iter()
      .any(|(p, t)| Path::new(p) == file && matches!(t, TimeInfoEntry::Entry { .. }));
    println!(
      "{} raw={raw} timestamp={time}",
      file.file_name().unwrap().to_str().unwrap()
    );
  }
  let changed = events
    .iter()
    .any(|(k, p)| *k == "changed" && Path::new(p) == context);
  println!("markers=true context_changed={changed}");
}
