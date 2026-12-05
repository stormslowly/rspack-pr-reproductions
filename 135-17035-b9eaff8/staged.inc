async fn trial(tree: Tree) -> bool {
    let state = subscriptions::SubscriptionState::new(Arc::new(watcher_manager::WatcherManager::new(Arc::new(ignored::IgnoredMatcher::default()), false)));
    let delta = state.update_with_start_time(Default::default(), (vec![tree.root.clone()], vec![]), Default::default(), tree.start, false).await.unwrap();
    let scanned = scan::scan_directory_tree(&state.manager, delta.dirs_to_scan, true, None).await;
    let parent = InternedPath::from(tree.file.parent().unwrap());
    assert!(state.manager.get(&parent).unwrap().files.contains_key(&tree.file));
    scanned.iter().any(|event| event.path == tree.file && event.kind == FsEventKind::Change)
}
