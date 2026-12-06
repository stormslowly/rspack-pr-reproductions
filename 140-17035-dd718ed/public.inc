struct Batch(mpsc::UnboundedSender<HashSet<String>>);
impl EventAggregateHandler for Batch {
    fn on_event_handle(&self, changed: HashSet<String>, removed: HashSet<String>) {
        let _ = self.0.send(changed.union(&removed).cloned().collect());
    }
    fn on_error(&self, error: rspack_error::Error) { panic!("{error}"); }
}
struct Raw;
impl EventHandler for Raw {}
async fn trial(f: Manifest) -> bool {
    let w = FsWatcher::new(FsWatcherOptions { aggregate_timeout: Some(20), follow_symlinks: false, ..Default::default() }, FsWatcherIgnored::None);
    let empty = || Vec::<InternedPath>::new().into_iter();
    let (tx, mut rx) = mpsc::unbounded_channel();
    w.watch((empty(),empty()), (vec![f.dir.clone()].into_iter(),empty()), (empty(),empty()), f.start, Box::new(Batch(tx)), Box::new(Raw)).await;
    tokio::time::timeout(Duration::from_secs(4), async {
        loop { if rx.recv().await.unwrap().contains(f.dir.to_str().unwrap()) { break; } }
    }).await.expect("a context change must be delivered");
    let fresh = f.fresh(w.collect_time_info_entries().1);
    w.close().await.unwrap();
    fresh
}
