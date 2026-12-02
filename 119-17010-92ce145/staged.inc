type State = subscriptions::SubscriptionState;
async fn bind(w: &FsWatcher, dirs: Vec<InternedPath>) -> State {
    let state = State::new(Arc::clone(&w.path_manager.watchers));
    state.update_with_start_time(Default::default(), (dirs, vec![]), Default::default(), SystemTime::now(), true).await.unwrap();
    state
}
fn snapshot(_: &FsWatcher, state: &State) -> (TimeInfoEntries, TimeInfoEntries) { state.collect_time_info_entries() }
async fn withdraw(_: &FsWatcher, state: &State, outer: InternedPath) {
    state.reset();
    state.update_with_start_time(Default::default(), (vec![], vec![outer]), Default::default(), SystemTime::now(), true).await.unwrap();
}
