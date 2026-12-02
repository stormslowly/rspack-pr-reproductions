async fn register_context_and_snapshot(w: &FsWatcher, path: &InternedPath) -> (TimeInfoEntries, TimeInfoEntries) {
    w.watch((std::iter::empty(), std::iter::empty()), (std::iter::once(path.clone()), std::iter::empty()),
        (std::iter::empty(), std::iter::empty()), SystemTime::now(), Box::new(Handler), Box::new(Handler)).await;
    w.collect_time_info_entries()
}
