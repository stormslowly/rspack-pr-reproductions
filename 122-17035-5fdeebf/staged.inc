type State = subscriptions::SubscriptionState;
fn create(ignore: FsWatcherIgnored) -> State {
    State::new(Arc::new(watcher_manager::WatcherManager::new(Arc::new(ignored::IgnoredMatcher::new(ignore)), false)))
}
async fn register(s: &State, dirs: Vec<InternedPath>, start: SystemTime) {
    s.update_with_start_time(Default::default(), (dirs, vec![]), Default::default(), start, false).await.unwrap();
}
async fn traverse(s: &State, roots: Vec<InternedPath>, start: SystemTime) {
    scan::scan_directory_tree(&s.manager, roots, true, false, Some(rspack_util::time::system_time_to_millis(start)), None).await;
}
async fn wait_for_child(s: &State, child: &InternedPath) {
    tokio::time::timeout(Duration::from_secs(8), async {
        while !s.manager.get(child).is_some_and(|dw| (dw.initial_scan_finished > 0 || dw.scan_generation > 0) && !dw.scanning) {
            tokio::task::yield_now().await;
        }
    }).await.expect("the old explicit child was scanned");
}
fn times(s: &State) -> (TimeInfoEntries, TimeInfoEntries) { s.collect_time_info_entries() }
