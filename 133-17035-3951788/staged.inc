async fn trial(delete: bool) -> bool {
    let f = Fixture::new();
    let state = subscriptions::SubscriptionState::new(Arc::new(watcher_manager::WatcherManager::new(Arc::new(ignored::IgnoredMatcher::default()), false)));
    let initial = state.update_with_start_time((vec![f.keep.clone()],vec![]),Default::default(),Default::default(),SystemTime::now(),false).await.unwrap();
    scan::scan_directory_tree(&state.manager, initial.dirs_to_scan, true, None).await;
    let start = f.change_directory(delete).await;
    scan::scan_directory_tree(&state.manager, vec![f.dir.clone()], false, None).await;
    if delete {
        let dw = state.manager.get(&f.dir).unwrap();
        assert!(dw.removed_times.get(&f.template).is_some_and(|at| *at >= rspack_util::time::system_time_to_millis(start)));
    }
    state.reset();
    let delta = state.update_with_start_time(Default::default(),(vec![f.dir.clone()],vec![]),Default::default(),start,false).await.unwrap();
    let scanned = scan::scan_directory_tree(&state.manager, delta.dirs_to_scan, true, None).await;
    !delta.attach_events.is_empty() || !scanned.is_empty()
}
