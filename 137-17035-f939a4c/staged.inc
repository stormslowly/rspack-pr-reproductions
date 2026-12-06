async fn trial(f: Input) -> bool {
    let state = subscriptions::SubscriptionState::new(Arc::new(watcher_manager::WatcherManager::new(Arc::new(ignored::IgnoredMatcher::default()), false)));
    let delta = state.update_with_start_time(Default::default(), Default::default(), (vec![f.subscription.clone()], vec![]), f.start, false).await.unwrap();
    let events = scan::scan_directory_tree(&state.manager, delta.dirs_to_scan, true, None).await;
    let parent = InternedPath::from(f.actual.parent().unwrap());
    assert!(state.manager.get(&parent).unwrap().files.contains_key(&f.actual));
    !delta.attach_events.is_empty() || !events.is_empty()
}
