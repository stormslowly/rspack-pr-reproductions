type State = paths::PathManager;
async fn register(state: &State, link: &InternedPath) {
    state.update_with_start_time(Default::default(), (vec![link.clone()], vec![]), Default::default(), SystemTime::now()).await.unwrap();
    state.scan_contexts(SystemTime::now()).await;
}
fn delete(state: &State, link: &InternedPath) {
    state.remove_file_time(link);
    state.remove_file_times_under(link);
}
