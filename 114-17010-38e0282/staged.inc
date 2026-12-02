type State = subscriptions::SubscriptionState;
async fn bind(paths: paths::PathManager, dirs: Vec<InternedPath>) -> State {
    let state = State::new(Arc::clone(&paths.watchers));
    state.update_with_start_time(Default::default(), (dirs, vec![]), Default::default(), SystemTime::now(), true).await.unwrap();
    state
}
async fn withdraw(state: &State, mid: InternedPath) {
    state.reset();
    state.update_with_start_time(Default::default(), (vec![], vec![mid]), Default::default(), SystemTime::now(), true).await.unwrap();
}
