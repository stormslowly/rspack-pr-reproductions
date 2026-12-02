type State = subscriptions::SubscriptionState;
async fn bind(paths: paths::PathManager, dirs: Vec<InternedPath>, ignored: FsWatcherIgnored) -> State {
    let mut manager = Arc::clone(&paths.watchers);
    drop(paths);
    Arc::get_mut(&mut manager).unwrap().ignored = Arc::new(ignored::IgnoredMatcher::new(ignored));
    let state = State::new(manager);
    state.update_with_start_time(Default::default(), (dirs, vec![]), Default::default(), SystemTime::now(), true).await.unwrap();
    state
}
async fn update(state: &State, remove: Vec<InternedPath>) {
    state.reset();
    state.update_with_start_time(Default::default(), (vec![], remove), Default::default(), SystemTime::now(), true).await.unwrap();
}
fn process_remove(state: &State, path: &InternedPath) {
    state.manager.handle_directory_removed(path);
}
