fn snapshots(watcher: &FsWatcher, path: &InternedPath) -> String {
    let public = read_file_time(watcher.collect_time_info_entries().0, path);
    format!("[{public}]")
}
