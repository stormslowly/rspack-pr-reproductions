include!(concat!(env!("CARGO_MANIFEST_DIR"), "/src/lib.rs"));

use std::time::Duration;
type Diff = (Vec<InternedPath>, Vec<InternedPath>);
const ORIGINAL: u64 = 1_600_000_000;

/* MODE */

fn write_at(path: &InternedPath, contents: &[u8], seconds: u64) {
  std::fs::write(path.as_path(), contents).unwrap();
  let file = std::fs::File::options().write(true).open(path.as_path()).unwrap();
  file.set_modified(SystemTime::UNIX_EPOCH + Duration::from_secs(ORIGINAL + seconds)).unwrap();
}

fn reported(manager: &watcher_manager::WatcherManager, path: &InternedPath) -> u64 {
  let owner = directory_watcher::DirectoryWatcher::owner(path).unwrap();
  let dw = manager.get(&owner).unwrap();
  let time::ReportedBaseline::Present(mtime) = dw.files[path].reported else {
    panic!("missing the previously reported file time");
  };
  mtime.duration_since(SystemTime::UNIX_EPOCH).unwrap().as_secs() - ORIGINAL
}

async fn retained_change(path: &InternedPath, same_batch: bool) -> String {
  let state = State::default();
  write_at(path, b"first contents", 0);
  let add = || (vec![path.clone()], vec![]);
  let remove = || (vec![], vec![path.clone()]);
  update(&state, add(), add()).await;
  update(&state, remove(), Default::default()).await;
  let before = reported(manager(&state), path);

  write_at(path, b"an edit while the rebuild is running", 60);
  if same_batch {
    update(&state, add(), remove()).await;
  } else {
    update(&state, add(), Default::default()).await;
    update(&state, Default::default(), remove()).await;
  }
  let after = reported(manager(&state), path);
  let disk = time::disk_mtime(path).unwrap().duration_since(SystemTime::UNIX_EPOCH).unwrap().as_secs() - ORIGINAL;

  // #17010 stages the state but keeps the production event filter in PathManager.
  // Give that filter the exact resulting DirectoryWatcher without rewriting its record.
  let filter = paths::PathManager::default();
  filter.update_with_start_time(add(), Default::default(), Default::default(), SystemTime::now()).await.unwrap();
  let owner = directory_watcher::DirectoryWatcher::owner(path).unwrap();
  let (key, dw) = manager(&state).directories.remove(&owner).unwrap();
  filter.watchers.directories.insert(key, dw);
  let changed = filter.has_mtime_changed(path);
  format!(r#"{{"before":{before},"disk":{disk},"after":{after},"changed":{changed}}}"#)
}

#[tokio::main(flavor = "current_thread")]
async fn main() {
  let root = tempfile::tempdir().unwrap();
  let path = InternedPath::from(root.path().join("optional-module.js"));
  let same = retained_change(&path, true).await;
  let separate = retained_change(&path, false).await;
  println!(r#"{{"sameBatch":{same},"separateBatches":{separate}}}"#);
}
