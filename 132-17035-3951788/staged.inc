async fn trial(f: Inputs) -> usize {
    let state = subscriptions::SubscriptionState::new(Arc::new(
        watcher_manager::WatcherManager::new(Arc::new(ignored::IgnoredMatcher::new(f.matcher())), false),
    ));
    let delta = state.update_with_start_time(
        (vec![f.input.clone()], vec![]), Default::default(), Default::default(), f.start, false,
    ).await.unwrap();
    let events = scan::scan_directory_tree(&state.manager, delta.dirs_to_scan, true, None).await;
    assert!(events.iter().any(|event| event.path == f.input && matches!(event.kind, FsEventKind::Change)));
    f.calls.load(Ordering::Relaxed)
}
