type State = paths::PathManager;
fn manager(state: &State) -> &watcher_manager::WatcherManager { &state.watchers }

async fn update(state: &State, files: Diff, missing: Diff) {
  state.reset();
  state.update_with_start_time(files, Default::default(), missing, SystemTime::now()).await.unwrap();
  let added: Vec<_> = state.access().files().1.iter().map(|p| p.clone()).collect();
  for path in added {
    let mtime = time::disk_mtime(&path).unwrap();
    state.set_file_time_if_absent(path, mtime);
  }
}
