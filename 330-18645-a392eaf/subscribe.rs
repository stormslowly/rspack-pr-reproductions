use rspack_paths::{AssertUtf8, InternedPath};
use rspack_util::fx_hash::FxHashSet;
use rspack_watcher::{EventAggregateHandler, EventHandler, FsWatcher};
use std::{
    fs,
    iter::{empty, once},
    sync::mpsc::{self, Sender, SyncSender},
    time::{Duration, SystemTime},
};
use tokio::time::timeout;

struct Discard;
impl EventHandler for Discard {}
impl EventAggregateHandler for Discard {
    fn on_event_handle(&self, _: FxHashSet<String>, _: FxHashSet<String>) {}
}

struct Forward {
    events: SyncSender<String>,
    entered: Sender<String>,
}

impl EventHandler for Forward {
    fn on_change(&self, path: String) -> rspack_error::Result<()> {
        self.entered.send(path.clone()).unwrap();
        self.events.send(path).unwrap();
        Ok(())
    }
}

struct Aggregate(Sender<FxHashSet<String>>);
impl EventAggregateHandler for Aggregate {
    fn on_event_handle(&self, changed: FxHashSet<String>, removed: FxHashSet<String>) {
        assert!(removed.is_empty());
        self.0.send(changed).unwrap();
    }
}

#[tokio::main(flavor = "current_thread")]
async fn main() {
    let mode = std::env::args().nth(1).unwrap();
    let capacity = std::env::args().nth(2).unwrap().parse().unwrap();
    let dir = tempfile::tempdir().unwrap();
    let root = dir.path().canonicalize().unwrap().assert_utf8();
    let start = SystemTime::now() - Duration::from_secs(5);
    let paths = ["a.js", "b.js"].map(|f| InternedPath::from(root.join(f)));
    for path in &paths {
        fs::write(path.as_str(), "export default 1").unwrap();
    }
    let ignored = if mode == "async" {
        rspack_watcher::FsWatcherIgnored::Function(std::sync::Arc::new(|_| {
            Box::pin(async { false })
        }))
    } else {
        rspack_watcher::FsWatcherIgnored::None
    };
    let watcher = FsWatcher::new(Default::default(), ignored);
    if mode != "cold" {
        watcher
            .watch(
                (empty(), empty()),
                (once(InternedPath::from(root)), empty()),
                (empty(), empty()),
                SystemTime::now(),
                Box::new(Discard),
                Box::new(Discard),
            )
            .await;
        let entries = watcher.collect_time_info_entries().0;
        assert!(
            paths
                .iter()
                .all(|p| entries.iter().any(|(f, _)| f == p.as_str()))
        );
        watcher.pause().unwrap();
        watcher.take_aggregated();
    }
    let (events, rx) = mpsc::sync_channel(capacity);
    let (entered, calls) = mpsc::channel();
    let (batches, batch) = mpsc::channel();
    let mut update = watcher.watch(
        (paths.clone().into_iter(), empty()),
        (empty(), empty()),
        (empty(), empty()),
        start,
        Box::new(Aggregate(batches)),
        Box::new(Forward { events, entered }),
    );
    let limit = Duration::from_secs(2);
    let expected = paths
        .iter()
        .map(|p| p.as_str().to_owned())
        .collect::<FxHashSet<_>>();
    let ready = timeout(limit, &mut update).await.is_ok();
    let observed = (0..2)
        .map(|_| calls.recv_timeout(limit).unwrap())
        .collect::<FxHashSet<_>>();
    assert_eq!(observed, expected);
    let raw = (0..2)
        .map(|_| rx.recv_timeout(limit).unwrap())
        .collect::<FxHashSet<_>>();
    assert_eq!(raw, expected);
    if !ready {
        timeout(limit, update).await.unwrap();
    }
    let changes = batch.recv_timeout(limit).unwrap();
    assert_eq!(changes, expected);
    timeout(limit, watcher.close()).await.unwrap().unwrap();
    assert!(rx.try_recv().is_err());
    assert!(batch.try_recv().is_err());
    println!(
        "{mode} capacity={capacity} watch_before_read={ready} raw={} aggregate={} closed",
        raw.len(),
        changes.len()
    );
}
