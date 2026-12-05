async fn trial(count: usize) -> bool {
    let f = Fixture::new(count);
    let state = subscriptions::SubscriptionState::new(Arc::new(watcher_manager::WatcherManager::new(Arc::new(ignored::IgnoredMatcher::default()), false)));
    let initial = state.update_with_start_time((vec![f.keep.clone()],vec![]),Default::default(),Default::default(),SystemTime::now(),false).await.unwrap();
    scan::scan_directory_tree(&state.manager, initial.dirs_to_scan, true, None).await;
    let start = f.read_then_delete().await;
    scan::scan_directory_tree(&state.manager, vec![f.dir.clone()], false, None).await;
    assert!(state.manager.get(&f.dir).unwrap().removed_times.contains_key(&f.target));
    f.clean_siblings().await;
    scan::scan_directory_tree(&state.manager, vec![f.dir.clone()], false, None).await;
    assert_eq!(state.manager.get(&f.dir).unwrap().removed_times.contains_key(&f.target), count < 1024);
    state.reset();
    let delta = state.update_with_start_time((vec![f.target.clone()],vec![]),Default::default(),Default::default(),start,false).await.unwrap();
    let scanned = scan::scan_directory_tree(&state.manager, delta.dirs_to_scan, true, None).await;
    delta.attach_events.iter().any(|(p,k)| *p == f.target && *k == FsEventKind::Remove)
      || scanned.iter().any(|ev| ev.path == f.target && ev.kind == FsEventKind::Remove)
}
