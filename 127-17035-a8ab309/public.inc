struct Aggregate(mpsc::UnboundedSender<HashSet<String>>);
impl EventAggregateHandler for Aggregate {
    fn on_event_handle(&self, changed: HashSet<String>, _removed: HashSet<String>) {
        let _ = self.0.send(changed);
    }
    fn on_error(&self, e: rspack_error::Error) {
        panic!("{e}");
    }
}
#[derive(Clone, Default)]
struct Events(Arc<Mutex<Vec<(String, bool)>>>);
impl EventHandler for Events {
    fn on_change(&self, p: String) -> rspack_error::Result<()> {
        self.0.lock().unwrap().push((p, false));
        Ok(())
    }
    fn on_delete(&self, p: String) -> rspack_error::Result<()> {
        self.0.lock().unwrap().push((p, true));
        Ok(())
    }
}
#[tokio::main(flavor = "current_thread")]
async fn main() {
    let f = fixture();
    let (g, ignored) = gate(f.marker.clone());
    let w = FsWatcher::new(
        FsWatcherOptions {
            aggregate_timeout: Some(20),
            ..Default::default()
        },
        ignored,
    );
    let empty = || Vec::<InternedPath>::new().into_iter();
    let (tx, mut rx) = mpsc::unbounded_channel();
    let log = Events::default();
    w.watch(
        (vec![f.switch.clone()].into_iter(), empty()),
        (vec![f.root.clone()].into_iter(), empty()),
        (empty(), empty()),
        SystemTime::now(),
        Box::new(Aggregate(tx.clone())),
        Box::new(log.clone()),
    )
    .await;
    tokio::time::sleep(Duration::from_millis(200)).await;
    fs::write(f.switch.as_path(), "start rebuild").unwrap();
    tokio::time::timeout(Duration::from_secs(5), async {
        loop {
            if rx
                .recv()
                .await
                .unwrap()
                .contains(f.switch.to_str().unwrap())
            {
                break;
            }
        }
    })
    .await
    .expect("rebuild input");
    w.pause().unwrap();
    let start = SystemTime::now();
    fs::rename(&f.ready, f.root.as_path()).unwrap();
    tokio::time::timeout(Duration::from_secs(6), g.entered.notified())
        .await
        .expect("recovery scan");
    fs::write(f.file.as_path(), "generated").unwrap();
    w.watch(
        (vec![f.file.clone()].into_iter(), empty()),
        (empty(), empty()),
        (empty(), empty()),
        start,
        Box::new(Aggregate(tx)),
        Box::new(log.clone()),
    )
    .await;
    assert!(f.file.is_file());
    g.release.notify_one();
    tokio::time::sleep(Duration::from_millis(450)).await;
    let removes = log
        .0
        .lock()
        .unwrap()
        .iter()
        .filter(|(p, r)| p == f.file.to_str().unwrap() && *r)
        .count();
    let before = log.0.lock().unwrap().len();
    fs::write(f.file.as_path(), "real edit").unwrap();
    until(
        || {
            log.0.lock().unwrap()[before..]
                .iter()
                .any(|(p, r)| p == f.file.to_str().unwrap() && !*r)
        },
        "real edit",
    )
    .await;
    let before_delete = log.0.lock().unwrap().len();
    fs::remove_file(f.file.as_path()).unwrap();
    until(
        || {
            log.0.lock().unwrap()[before_delete..]
                .iter()
                .any(|(p, r)| p == f.file.to_str().unwrap() && *r)
        },
        "actual deletion",
    )
    .await;
    w.close().await.unwrap();
    println!(
        r#"{{"falseRemoves":{},"realEdit":true,"realDelete":true}}"#,
        removes
    );
}
