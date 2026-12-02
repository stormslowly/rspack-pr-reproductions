async fn expand(paths: &paths::PathManager, inner: InternedPath, next: InternedPath) -> (TimeInfoEntries, TimeInfoEntries) {
    paths.reset();
    paths.update_with_start_time(Default::default(), (vec![next], vec![inner]), Default::default(), SystemTime::now()).await.unwrap();
    let during = paths.collect_time_info_entries().0;
    paths.scan_contexts(SystemTime::now()).await;
    (during, paths.collect_time_info_entries().0)
}
