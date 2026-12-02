fn snapshot(watcher: &FsWatcher) -> (TimeInfoEntries, TimeInfoEntries) {
    subscriptions::collect_time_info_entries(&watcher.path_manager.watchers)
}
