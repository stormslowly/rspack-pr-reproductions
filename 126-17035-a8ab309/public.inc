struct Batch(mpsc::UnboundedSender<HashSet<String>>);
impl EventAggregateHandler for Batch {
    fn on_event_handle(&self, mut changed: HashSet<String>, removed: HashSet<String>) {
        changed.extend(removed);
        let _ = self.0.send(changed);
    }
    fn on_error(&self, e: rspack_error::Error) {
        panic!("{e}");
    }
}
struct Item;
impl EventHandler for Item {}
async fn trial(alternate: bool) -> usize {
    let f = inputs(alternate);
    tokio::time::sleep(Duration::from_millis(500)).await;
    let start = SystemTime::now();
    let w = FsWatcher::new(
        FsWatcherOptions {
            aggregate_timeout: Some(30),
            ..Default::default()
        },
        FsWatcherIgnored::None,
    );
    let (tx, mut rx) = mpsc::unbounded_channel();
    let empty = || Vec::<InternedPath>::new().into_iter();
    w.watch(
        (
            vec![f.requested.clone(), f.marker.clone()].into_iter(),
            empty(),
        ),
        (vec![f.root.clone()].into_iter(), empty()),
        (empty(), empty()),
        start,
        Box::new(Batch(tx)),
        Box::new(Item),
    )
    .await;
    tokio::time::sleep(Duration::from_millis(850)).await;
    let mut stale = 0;
    while let Ok(paths) = rx.try_recv() {
        if paths.contains(f.requested.to_str().unwrap()) {
            stale += 1;
        }
    }
    assert!(f.requested.is_file());
    fs::write(f.marker.as_path(), "new control").unwrap();
    tokio::time::timeout(Duration::from_secs(6), async {
        loop {
            if rx
                .recv()
                .await
                .unwrap()
                .contains(f.marker.to_str().unwrap())
            {
                break;
            }
        }
    })
    .await
    .expect("real control edit");
    w.close().await.unwrap();
    stale
}
