struct Aggregate(mpsc::UnboundedSender<HashSet<String>>);
impl EventAggregateHandler for Aggregate {
    fn on_event_handle(&self, changed: HashSet<String>, _deleted: HashSet<String>) { self.0.send(changed).unwrap(); }
    fn on_error(&self, err: rspack_error::Error) { panic!("watch error: {err}"); }
}
struct Raw;
impl EventHandler for Raw {}

async fn wait_for_file(rx: &mut mpsc::UnboundedReceiver<HashSet<String>>, file: &std::path::Path) {
    let target = file.to_str().unwrap();
    tokio::time::timeout(Duration::from_secs(5), async {
        loop { if rx.recv().await.unwrap().contains(target) { break; } }
    }).await.expect("expected a watch aggregate for entry.js");
}

#[tokio::main(flavor = "current_thread")]
async fn main() {
    let f = fixture();
    let w = FsWatcher::new(FsWatcherOptions { aggregate_timeout: Some(15), ..Default::default() }, FsWatcherIgnored::None);
    let (tx1, mut rx1) = mpsc::unbounded_channel();
    let empty = || Vec::<InternedPath>::new().into_iter();
    w.watch((vec![f.file.clone()].into_iter(),empty()), (empty(),empty()), (empty(),empty()), f.first_start, Box::new(Aggregate(tx1)), Box::new(Raw)).await;
    wait_for_file(&mut rx1, f.file.as_path()).await;
    w.pause().unwrap();
    w.take_aggregated();
    let (tx2, mut rx2) = mpsc::unbounded_channel();
    w.watch((empty(),empty()), (vec![f.dir.clone()].into_iter(),empty()), (empty(),empty()), f.second_start, Box::new(Aggregate(tx2)), Box::new(Raw)).await;
    tokio::time::sleep(Duration::from_millis(450)).await;
    let mut stale = 0;
    while let Ok(changed) = rx2.try_recv() {
        if changed.contains(f.file.to_str().unwrap()) { stale += 1; }
    }
    fs::write(f.file.as_path(), "real edit").unwrap();
    wait_for_file(&mut rx2, f.file.as_path()).await;
    w.close().await.unwrap();
    println!(r#"{{"staleEvents":{},"realEdit":true}}"#, stale);
}
