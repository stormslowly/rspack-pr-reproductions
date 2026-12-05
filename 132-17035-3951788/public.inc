struct Batch(mpsc::UnboundedSender<HashSet<String>>);
impl EventAggregateHandler for Batch {
    fn on_event_handle(&self, changed: HashSet<String>, _removed: HashSet<String>) {
        let _ = self.0.send(changed);
    }
    fn on_error(&self, error: rspack_error::Error) {
        eprintln!("watcher error: {error}");
    }
}
struct Raw;
impl EventHandler for Raw {}

async fn trial(f: Inputs) -> usize {
    let watcher = FsWatcher::new(
        FsWatcherOptions { follow_symlinks: false, aggregate_timeout: Some(20), ..Default::default() },
        f.matcher(),
    );
    let (tx, mut rx) = mpsc::unbounded_channel();
    let empty = || Vec::<InternedPath>::new().into_iter();
    watcher.watch(
        (vec![f.input.clone()].into_iter(), empty()), (empty(), empty()), (empty(), empty()),
        f.start, Box::new(Batch(tx)), Box::new(Raw),
    ).await;
    tokio::time::timeout(Duration::from_secs(10), async {
        loop {
            let paths = rx.recv().await.unwrap();
            if paths.contains(f.input.to_str().unwrap()) { break; }
        }
    }).await.expect("manifest change");
    watcher.close().await.unwrap();
    f.calls.load(Ordering::Relaxed)
}
