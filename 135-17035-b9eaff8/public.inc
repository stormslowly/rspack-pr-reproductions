struct Batch(mpsc::UnboundedSender<HashSet<String>>);
impl EventAggregateHandler for Batch {
    fn on_event_handle(&self, changed: HashSet<String>, removed: HashSet<String>) {
        let _ = self.0.send(changed.union(&removed).cloned().collect());
    }
    fn on_error(&self, error: rspack_error::Error) { panic!("{error}"); }
}
struct Raw;
impl EventHandler for Raw {}
async fn trial(tree: Tree) -> bool {
    let w = FsWatcher::new(FsWatcherOptions { aggregate_timeout: Some(20), follow_symlinks: false, ..Default::default() }, FsWatcherIgnored::None);
    let empty = || Vec::<InternedPath>::new().into_iter();
    let (tx, mut rx) = mpsc::unbounded_channel();
    w.watch((empty(),empty()), (vec![tree.root.clone()].into_iter(),empty()), (empty(),empty()), tree.start, Box::new(Batch(tx)),Box::new(Raw)).await;
    let got = tokio::time::timeout(Duration::from_secs(2), async {
        loop {
            let paths = rx.recv().await.unwrap();
            if paths.contains(tree.root.to_str().unwrap()) { return true; }
        }
    }).await.unwrap_or(false);
    let (files, _) = w.collect_time_info_entries();
    assert!(files.iter().any(|(path, _)| path.as_str() == tree.file.to_str().unwrap()), "leaf must have been scanned");
    w.close().await.unwrap();
    got
}
