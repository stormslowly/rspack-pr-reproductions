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
async fn trial(demote: bool, optional: bool) -> bool {
    let f = Fixture::new(optional);
    let watcher = FsWatcher::new(
        FsWatcherOptions {
            aggregate_timeout: Some(25),
            ..Default::default()
        },
        FsWatcherIgnored::None,
    );
    let empty = || Vec::<InternedPath>::new().into_iter();
    let root = InternedPath::from(f.keep.parent().unwrap());
    {
        let (tx, mut rx) = mpsc::unbounded_channel();
        watcher
            .watch(
                (vec![f.keep.clone()].into_iter(), empty()),
                (
                    if demote {
                        vec![root.clone()].into_iter()
                    } else {
                        empty()
                    },
                    empty(),
                ),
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
    if demote {
        let (tx, mut rx) = mpsc::unbounded_channel();
        watcher
            .watch(
                (empty(), empty()),
                (empty(), vec![root].into_iter()),
                (empty(), empty()),
                SystemTime::now(),
                Box::new(Batch(tx)),
                Box::new(Raw),
            )
            .await;
        tokio::time::sleep(Duration::from_millis(120)).await;
        fs::write(f.keep.as_path(), "second rebuild").unwrap();
        assert!(
            wait_for_input(&mut rx, &f.keep, Duration::from_secs(5)).await,
            "keep.txt must still be watched"
        );
        watcher.pause().unwrap();
    }
    let build_start = f.build_and_edit(optional).await;
    let (files, missing) = additions(&f.input, optional);
    let (tx, mut rx) = mpsc::unbounded_channel();
    watcher
        .watch(
            (files.into_iter(), empty()),
            (empty(), empty()),
            (missing.into_iter(), empty()),
            build_start,
            Box::new(Batch(tx)),
            Box::new(Raw),
        )
        .await;
    let caught = wait_for_input(&mut rx, &f.input, Duration::from_millis(900)).await;
    fs::write(f.input.as_path(), "CONTROL").unwrap();
    assert!(
        wait_for_input(&mut rx, &f.input, Duration::from_secs(5)).await,
        "post-registration edit must be delivered"
    );
    watcher.close().await.unwrap();
    caught
}

#[tokio::main(flavor = "current_thread")]
async fn main() {
    let ordinary = trial(false, false).await;
    let demoted = trial(true, false).await;
    let ordinary_missing = trial(false, true).await;
    let demoted_missing = trial(true, true).await;
    println!(
        r#"{{"ordinary":{ordinary},"demoted":{demoted},"ordinaryMissing":{ordinary_missing},"demotedMissing":{demoted_missing}}}"#
    );
}
