type State = paths::PathManager;
async fn bind(paths: State, _: Vec<InternedPath>, _: FsWatcherIgnored) -> State { paths }
async fn update(state: &State, remove: Vec<InternedPath>) {
    state.reset();
    state.update_with_start_time(Default::default(), (vec![], remove), Default::default(), SystemTime::now()).await.unwrap();
}
fn process_remove(state: &State, path: &InternedPath) {
    state.remove_file_time(path);
    state.remove_file_times_under(path);
}
