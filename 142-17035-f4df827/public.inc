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
    let child = f.listed.clone();
    let slow = f.slow.clone();
    let schedule = std::sync::atomic::AtomicBool::new(f.during);
    let ignored = FsWatcherIgnored::Function(Arc::new(move |raw| {
        let p = std::path::Path::new(&raw);
        if p == child.as_path() && schedule.swap(false, std::sync::atomic::Ordering::SeqCst) {
            let file = child.join("page.html");
            std::thread::spawn(move || {
                std::thread::sleep(Duration::from_millis(40));
                fs::remove_file(file).unwrap();
            });
        }
        let gate = p.parent() == Some(slow.as_path());
        Box::pin(async move {
            if gate { tokio::time::sleep(Duration::from_millis(1)).await; }
            false
        })
    }));
    let w = FsWatcher::new(FsWatcherOptions { aggregate_timeout: Some(550), follow_symlinks: false, ..Default::default() }, ignored);
    let empty = || Vec::<InternedPath>::new().into_iter();
    let (tx, mut rx) = mpsc::unbounded_channel();
    w.watch((empty(),empty()), (vec![f.dir.clone(), f.slow.clone()].into_iter(),empty()), (empty(),empty()), f.start, Box::new(Batch(tx)), Box::new(Raw)).await;
    tokio::time::timeout(Duration::from_secs(4), async {
        loop { if rx.recv().await.unwrap().contains(f.dir.to_str().unwrap()) { break; } }
    }).await.expect("a context change must be delivered");
    assert!(!f.listed.join("page.html").exists());
    let fresh = f.fresh(w.collect_time_info_entries().1);
    w.close().await.unwrap();
    fresh
}
