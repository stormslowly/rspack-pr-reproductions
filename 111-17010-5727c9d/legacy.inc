fn snapshot(watcher: &FsWatcher) -> (TimeInfoEntries, TimeInfoEntries) {
    watcher.collect_time_info_entries()
}
