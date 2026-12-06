async fn trial(f: Manifest) -> bool {
    let s = subscriptions::SubscriptionState::new(Arc::new(watcher_manager::WatcherManager::new(Arc::new(ignored::IgnoredMatcher::default()), false)));
    let delta = s.update_with_start_time(Default::default(), (vec![f.dir.clone()], vec![]), Default::default(), f.start, false).await.unwrap();
    let events = scan::scan_directory_tree(&s.manager, delta.dirs_to_scan, true, None).await;
    assert!(events.iter().any(|e| e.path.starts_with(f.dir.as_path()) && e.kind == FsEventKind::Change));
    f.fresh(s.collect_time_info_entries().1)
}
