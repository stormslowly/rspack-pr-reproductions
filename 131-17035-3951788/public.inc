struct Batch(mpsc::UnboundedSender<HashSet<String>>);
impl EventAggregateHandler for Batch {
    fn on_event_handle(&self, changed: HashSet<String>, _removed: HashSet<String>) {
        let _ = self.0.send(changed);
    }
    fn on_error(&self, error: rspack_error::Error) {
        panic!("{error}");
    }
}
struct Raw;
impl EventHandler for Raw {}
async fn wait_for_input(
    rx: &mut mpsc::UnboundedReceiver<HashSet<String>>,
    input: &InternedPath,
    timeout: Duration,
) -> bool {
    tokio::time::timeout(timeout, async {
        while let Some(paths) = rx.recv().await {
            if paths.contains(input.to_str().unwrap()) {
                return true;
            }
        }
        false
    })
    .await
    .unwrap_or(false)
}
async fn trial(later: bool, link: bool) -> bool {
    let f = Inputs::new(link);
    let watcher = FsWatcher::new(
        FsWatcherOptions {
            aggregate_timeout: Some(25),
            follow_symlinks: true,
            ..Default::default()
        },
        FsWatcherIgnored::None,
    );
    let empty = || Vec::<InternedPath>::new().into_iter();
    if later {
        let (tx, mut rx) = mpsc::unbounded_channel();
        watcher
            .watch(
                (vec![f.keep.clone()].into_iter(), empty()),
                (empty(), empty()),
                (empty(), empty()),
                SystemTime::now(),
                Box::new(Batch(tx)),
                Box::new(Raw),
            )
            .await;
        tokio::time::sleep(Duration::from_millis(100)).await;
        fs::write(f.keep.as_path(), "rebuild").unwrap();
        assert!(wait_for_input(&mut rx, &f.keep, Duration::from_secs(5)).await);
        watcher.pause().unwrap();
    }
    let build_start = f.edit_during_build().await;
    let (tx, mut rx) = mpsc::unbounded_channel();
    watcher
        .watch(
            (vec![f.input.clone()].into_iter(), empty()),
            (empty(), empty()),
            (empty(), empty()),
            build_start,
            Box::new(Batch(tx)),
            Box::new(Raw),
        )
        .await;
    let caught = wait_for_input(&mut rx, &f.input, Duration::from_millis(900)).await;
    watcher.close().await.unwrap();
    caught
}

#[tokio::main(flavor = "current_thread")]
async fn main() {
    let fresh = trial(false, true).await;
    let cached = trial(true, true).await;
    let direct = trial(true, false).await;
    println!(r#"{{"freshLink":{fresh},"cachedLink":{cached},"directControl":{direct}}}"#);
}
