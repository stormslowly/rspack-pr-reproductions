async fn expand(paths: &paths::PathManager, inner: InternedPath, next: InternedPath) -> (TimeInfoEntries, TimeInfoEntries) {
    let state = subscriptions::SubscriptionState::new(Arc::clone(&paths.watchers));
    state.update_with_start_time(Default::default(), (vec![inner.clone()], vec![]), Default::default(), SystemTime::now(), true).await.unwrap();
    state.reset();
    let delta = state.update_with_start_time(Default::default(), (vec![next.clone()], vec![inner]), Default::default(), SystemTime::now(), true).await.unwrap();
    let during = state.collect_time_info_entries().0;
    // Feed the roots requested by the staged update to the existing scanner on the same directory graph.
    assert_eq!(delta.added_directories, vec![next]);
    paths.reset();
    for dir in delta.added_directories {
        paths.access().directories().1.insert(dir);
    }
    paths.scan_contexts(SystemTime::now()).await;
    state.manager.prune_deferred(delta.deferred_prune);
    (during, state.collect_time_info_entries().0)
}
