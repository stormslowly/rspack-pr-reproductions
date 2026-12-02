type State = paths::PathManager;

async fn update(state: &State, files: Diff, contexts: Diff, missing: Diff) {
    state.reset();
    state.update_with_start_time(files, contexts, missing, SystemTime::now()).await.unwrap();
    let added: Vec<_> = state.access().files().1.iter().map(|p| p.clone()).collect();
    for path in added {
        let mtime = time::disk_mtime(&path).unwrap();
        state.set_file_time_if_absent(path, mtime);
    }
}

fn manager(state: &State) -> &watcher_manager::WatcherManager { &state.watchers }

async fn scan_link(state: &State, _: &InternedPath) {
    state.scan_contexts(SystemTime::now()).await;
}
