include!(concat!(env!("CARGO_MANIFEST_DIR"), "/src/lib.rs"));

struct Handler;
impl EventHandler for Handler {}
impl EventAggregateHandler for Handler {
  fn on_event_handle(&self, _: HashSet<String>, _: HashSet<String>) {}
  fn on_error(&self, error: rspack_error::Error) { panic!("{error}"); }
}

async fn subscribe(watcher: &FsWatcher, added: Vec<InternedPath>, removed: Vec<InternedPath>) {
  watcher.watch(
    (added.into_iter(), removed.into_iter()),
    (std::iter::empty(), std::iter::empty()),
    (std::iter::empty(), std::iter::empty()),
    SystemTime::now(),
    Box::new(Handler), Box::new(Handler),
  ).await;
}

/* MODE */

#[tokio::main(flavor = "current_thread")]
async fn main() {
  let root = tempfile::tempdir().unwrap();
  let watcher = FsWatcher::new(FsWatcherOptions::default(), FsWatcherIgnored::None);
  let mut prefixes = Vec::new();
  let mut directory_watchers = Vec::new();
  let mut registered = Vec::new();
  let mut indexed = Vec::new();
  for batch in 0..3 {
    let mut files = Vec::new();
    for index in 0..16 {
      let prefix = root.path().join(format!("output-{batch}-{index}"));
      let directory = prefix.join("src");
      std::fs::create_dir_all(&directory).unwrap();
      let file = directory.join("entry.js");
      std::fs::write(&file, b"export default 1").unwrap();
      std::fs::File::open(&file).unwrap()
        .set_modified(SystemTime::UNIX_EPOCH + std::time::Duration::from_secs(1_600_000_000))
        .unwrap();
      prefixes.push(InternedPath::from(prefix));
      files.push(InternedPath::from(file));
    }
    subscribe(&watcher, files.clone(), Vec::new()).await;
    assert!(watcher.path_manager.watchers.directories.len() >= files.len());
    assert!(prefixes.iter().rev().take(files.len()).all(|p| indexed_ancestor(&watcher, p)));
    subscribe(&watcher, Vec::new(), files).await;
    directory_watchers.push(watcher.path_manager.watchers.directories.len());
    registered.push(prefixes.iter().filter(|p| watcher.path_manager.may_contain_records(p)).count());
    indexed.push(prefixes.iter().filter(|p| indexed_ancestor(&watcher, p)).count());
  }
  watcher.close().await.unwrap();
  println!(r#"{{"directoryWatchers":{directory_watchers:?},"registered":{registered:?},"indexed":{indexed:?}}}"#);
}
