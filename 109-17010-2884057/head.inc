fn snapshots(watcher: &FsWatcher, path: &InternedPath) -> String {
    let public = read_file_time(watcher.collect_time_info_entries().0, path);
    let (files, _) = subscriptions::collect_time_info_entries(&watcher.path_manager.watchers);
    let staged = read_file_time(files, path);
    format!("[{public},{staged}]")
}
