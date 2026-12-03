type State = subscriptions::SubscriptionState;
fn inspect_inflight(s: &State, root: &InternedPath, leaf: &InternedPath) {
    let dw = s.manager.get(root).unwrap();
    eprintln!("replacement waiting: generation={}, scanning={}, protected={}",
        dw.scan_generation, dw.scanning, dw.live_updated_during_scan.contains(leaf));
}
fn init(ignored: FsWatcherIgnored) -> State {
    State::new(Arc::new(watcher_manager::WatcherManager::new(Arc::new(ignored::IgnoredMatcher::new(ignored)), false)))
}
async fn update(s: &State, dirs: (Vec<InternedPath>, Vec<InternedPath>)) {
    s.reset();
    s.update_with_start_time(Default::default(), dirs, Default::default(), SystemTime::now(), true).await.unwrap();
}
async fn scan_root(s: &State, root: &InternedPath) { scan::scan_directory(&s.manager, root, true, false, None, &[]).await; }
async fn created(s: &State, dir: &InternedPath) {
    let m = std::fs::metadata(dir.as_path()).unwrap();
    assert!(s.manager.record_discovered_directory(dir, m.created().unwrap_or(m.modified().unwrap()), Some(m.modified().unwrap()), false));
}
