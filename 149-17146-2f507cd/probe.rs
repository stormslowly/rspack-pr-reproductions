use rspack_paths::InternedPath;
use rspack_util::fx_hash::FxHashSet;
use rspack_watcher::{
  EventAggregateHandler, EventHandler, FsWatcher, FsWatcherIgnored, FsWatcherOptions,
};
use std::{
  collections::HashMap,
  fs, iter,
  os::unix::fs::symlink,
  sync::{Arc, Mutex},
  time::{Duration, SystemTime},
};
#[derive(Default, Clone)]
struct Callbacks(Arc<Mutex<HashMap<String, usize>>>);
impl EventHandler for Callbacks {
  fn on_change(&self, path: String) -> rspack_error::Result<()> {
    *self.0.lock().unwrap().entry(path).or_default() += 1;
    Ok(())
  }
}
impl EventAggregateHandler for Callbacks {
  fn on_event_handle(&self, _: FxHashSet<String>, _: FxHashSet<String>) {}
}
async fn watch(
  w: &FsWatcher,
  add: Vec<InternedPath>,
  remove: Vec<InternedPath>,
  start: SystemTime,
  callbacks: &Callbacks,
) {
  w.watch(
    (add.into_iter(), remove.into_iter()),
    (iter::empty(), iter::empty()),
    (iter::empty(), iter::empty()),
    start,
    Box::new(callbacks.clone()),
    Box::new(callbacks.clone()),
  )
  .await;
}
async fn measure(count: usize) {
  let temp = tempfile::tempdir().unwrap();
  let root = temp.path().canonicalize().unwrap();
  let pkg = root.join("package");
  fs::create_dir(&pkg).unwrap();
  let target = pkg.join("index.js");
  fs::write(&target, "first").unwrap();
  let mut aliases = Vec::new();
  for n in 0..count {
    let link = root.join(format!("alias{n}"));
    symlink(&pkg, &link).unwrap();
    aliases.push(InternedPath::from(link.join("index.js")));
  }
  tokio::time::sleep(Duration::from_millis(2200)).await;
  let w = FsWatcher::new(
    FsWatcherOptions {
      follow_symlinks: true,
      aggregate_timeout: Some(30),
      ..Default::default()
    },
    FsWatcherIgnored::None,
  );
  let callbacks = Callbacks::default();
  watch(
    &w,
    vec![InternedPath::from(target.clone())],
    vec![],
    SystemTime::now(),
    &callbacks,
  )
  .await;
  tokio::time::sleep(Duration::from_millis(200)).await;
  callbacks.0.lock().unwrap().clear();
  w.pause().unwrap();
  let start = SystemTime::now();
  tokio::time::sleep(Duration::from_millis(30)).await;
  fs::write(&target, "second").unwrap();
  let deadline = tokio::time::Instant::now() + Duration::from_secs(3);
  while !callbacks
    .0
    .lock()
    .unwrap()
    .contains_key(target.to_str().unwrap())
  {
    assert!(
      tokio::time::Instant::now() < deadline,
      "first watcher missed edit"
    );
    tokio::time::sleep(Duration::from_millis(20)).await;
  }
  tokio::time::sleep(Duration::from_millis(200)).await;
  callbacks.0.lock().unwrap().clear();
  watch(&w, aliases.clone(), vec![], start, &callbacks).await;
  tokio::time::sleep(Duration::from_millis(800)).await;
  {
    let counts = callbacks.0.lock().unwrap();
    let alias_counts: Vec<_> = aliases
      .iter()
      .map(|p| counts.get(p.to_str().unwrap()).copied().unwrap_or(0))
      .collect();
    println!(
      "result n={count} min={} max={} total={} real={}",
      alias_counts.iter().min().unwrap(),
      alias_counts.iter().max().unwrap(),
      alias_counts.iter().sum::<usize>(),
      counts.get(target.to_str().unwrap()).copied().unwrap_or(0)
    );
  }
  w.close().await.unwrap();
}

#[tokio::test]
async fn add_aliases_after_file_edit() {
  for count in [8, 32] {
    measure(count).await;
  }
}
