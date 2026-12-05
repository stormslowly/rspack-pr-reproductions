struct Batch(mpsc::UnboundedSender<HashSet<String>>);
impl EventAggregateHandler for Batch {
    fn on_event_handle(&self, changed: HashSet<String>, removed: HashSet<String>) {
        let _ = self.0.send(changed.union(&removed).cloned().collect());
    }
    fn on_error(&self, error: rspack_error::Error) { panic!("{error}"); }
}
struct Raw;
impl EventHandler for Raw {}
async fn trial(count: usize) -> bool {
    let f = Fixture::new(count);
    let w = FsWatcher::new(FsWatcherOptions { aggregate_timeout: Some(20), follow_symlinks: false, ..Default::default() }, FsWatcherIgnored::None);
    let empty = || Vec::<InternedPath>::new().into_iter();
    let (tx, mut rx) = mpsc::unbounded_channel();
    w.watch((vec![f.keep.clone()].into_iter(),empty()),(empty(),empty()),(empty(),empty()),SystemTime::now()-Duration::from_secs(3),Box::new(Batch(tx)),Box::new(Raw)).await;
    let first = tokio::time::timeout(Duration::from_secs(3), rx.recv()).await.unwrap().unwrap();
    assert!(first.contains(f.keep.to_str().unwrap()));
    w.pause().unwrap();
    w.take_aggregated();
    let start = f.read_then_delete().await;
    f.clean_siblings().await;
    let (tx, mut rx) = mpsc::unbounded_channel();
    w.watch((vec![f.target.clone()].into_iter(),empty()),(empty(),empty()),(empty(),empty()),start,Box::new(Batch(tx)),Box::new(Raw)).await;
    let got = tokio::time::timeout(Duration::from_millis(1200), async {
        loop {
            let paths = rx.recv().await.unwrap();
            if paths.contains(f.target.to_str().unwrap()) { return true; }
        }
    }).await.unwrap_or(false);
    w.close().await.unwrap();
    got
}
