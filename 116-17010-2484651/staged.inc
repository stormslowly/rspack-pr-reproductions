type State = subscriptions::SubscriptionState;

fn monitors_intermediate(state: &State, dir: &InternedPath) -> bool {
    state.manager.active_nested_directories().contains(dir)
}

async fn bind(paths: paths::PathManager, dirs: Vec<InternedPath>, excluded: Option<&InternedPath>) -> State {
    let mut manager = Arc::clone(&paths.watchers);
    drop(paths);
    // Keep the real scan's directory graph and give staged updates the same ignore predicate.
    Arc::get_mut(&mut manager).unwrap().ignored = Arc::new(ignored::IgnoredMatcher::new(options(excluded)));
    if let Some(dir) = excluded {
        assert!(manager.is_ignored_path(dir.as_path()).await);
    }
    let state = State::new(manager);
    state.update_with_start_time(Default::default(), (dirs, vec![]), Default::default(), SystemTime::now(), true).await.unwrap();
    state
}
async fn update(state: &State, removed: Vec<InternedPath>) {
    state.reset();
    state.update_with_start_time(Default::default(), (vec![], removed), Default::default(), SystemTime::now(), true).await.unwrap();
}
