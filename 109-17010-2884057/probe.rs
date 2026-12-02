include!(concat!(env!("CARGO_MANIFEST_DIR"), "/src/lib.rs"));

use std::{fs, time::Duration};
use tokio::sync::Notify;

struct Handler;
impl EventHandler for Handler {}
impl EventAggregateHandler for Handler {
    fn on_event_handle(&self, _: HashSet<String>, _: HashSet<String>) {}
    fn on_error(&self, error: rspack_error::Error) { panic!("{error}"); }
}

#[derive(Default)]
struct Pending {
    armed: AtomicBool,
    entered: Notify,
    resume: Notify,
}

fn read_file_time(entries: TimeInfoEntries, path: &InternedPath) -> String {
    let (_, entry) = entries.iter()
        .find(|(name, _)| name == &path.to_string_lossy()).expect("registered file");
    match entry {
        TimeInfoEntry::Entry { timestamp, .. } => timestamp.to_string(),
        TimeInfoEntry::Null => "null".into(),
        other => panic!("unexpected file timestamp {other:?}"),
    }
}

/* MODE */

async fn wait_until(condition: impl Fn() -> bool) {
    tokio::time::timeout(Duration::from_secs(10), async {
        while !condition() {
            tokio::time::sleep(Duration::from_millis(5)).await;
        }
    }).await.expect("timed out waiting for the file event");
}

async fn observe(as_missing: bool) -> String {
    let temp = tempfile::tempdir().unwrap();
    let dir = temp.path().join("src");
    fs::create_dir(&dir).unwrap();
    let source = InternedPath::from(dir.join("entry.js"));
    let replacement = temp.path().join("replacement");
    fs::write(source.as_path(), b"first").unwrap();
    fs::write(&replacement, b"second").unwrap();
    for (path, ms) in [(source.as_path(), 1_600_000_000_125), (replacement.as_path(), 1_600_000_060_125)] {
        fs::File::open(path).unwrap().set_modified(SystemTime::UNIX_EPOCH + Duration::from_millis(ms)).unwrap();
    }

    let pending = Arc::new(Pending::default());
    let target = source.to_string_lossy().into_owned();
    let gate = Arc::clone(&pending);
    let ignored = FsWatcherIgnored::Function(Arc::new(move |path| {
        let block = path == target && gate.armed.load(Ordering::Acquire);
        let gate = Arc::clone(&gate);
        Box::pin(async move {
            if block {
                gate.entered.notify_one();
                gate.resume.notified().await;
            }
            false
        })
    }));
    let watcher = FsWatcher::new(FsWatcherOptions::default(), ignored);
    let (files, missing) = if as_missing {
        (vec![], vec![source.clone()])
    } else {
        (vec![source.clone()], vec![])
    };
    watcher.watch(
        (files.into_iter(), std::iter::empty()),
        (std::iter::empty(), std::iter::empty()),
        (missing.into_iter(), std::iter::empty()),
        SystemTime::now(), Box::new(Handler), Box::new(Handler),
    ).await;
    wait_until(|| read_file_time(watcher.collect_time_info_entries().0, &source) == "1600000000125").await;

    fs::remove_file(source.as_path()).unwrap();
    wait_until(|| watcher.path_manager.is_known_absent(&source)).await;
    let removed = snapshots(&watcher, &source);

    pending.armed.store(true, Ordering::Release);
    fs::rename(replacement, source.as_path()).unwrap();
    tokio::time::timeout(Duration::from_secs(10), pending.entered.notified()).await
        .expect("the recreated file must reach the event filter");
    assert_eq!(fs::read(source.as_path()).unwrap(), b"second");
    assert!(watcher.path_manager.is_known_absent(&source));
    let queued = snapshots(&watcher, &source);

    pending.armed.store(false, Ordering::Release);
    pending.resume.notify_one();
    wait_until(|| !watcher.path_manager.is_known_absent(&source)).await;
    let delivered = snapshots(&watcher, &source);
    watcher.close().await.unwrap();
    format!(r#"{{"removed":{removed},"pending":{queued},"delivered":{delivered}}}"#)
}

#[tokio::main(flavor = "current_thread")]
async fn main() {
    let file = observe(false).await;
    let missing = observe(true).await;
    println!(r#"{{"file":{file},"missing":{missing}}}"#);
}
