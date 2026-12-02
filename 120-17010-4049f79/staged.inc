type State = subscriptions::SubscriptionState;
async fn bind(w: &FsWatcher, file: &InternedPath) -> State {
    let state = State::new(Arc::clone(&w.path_manager.watchers));
    state.update_with_start_time(Default::default(), Default::default(), (vec![file.clone()], vec![]), SystemTime::now(), true).await.unwrap();
    state
}
fn collect(_: &FsWatcher, state: &State) -> (TimeInfoEntries, TimeInfoEntries) { state.collect_time_info_entries() }
async fn update_context(_: &FsWatcher, state: &State, contexts: Diff) {
    state.reset();
    state.update_with_start_time(Default::default(), contexts, Default::default(), SystemTime::now(), true).await.unwrap();
}
