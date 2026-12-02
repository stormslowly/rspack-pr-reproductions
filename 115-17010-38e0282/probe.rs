include!(concat!(env!("CARGO_MANIFEST_DIR"), "/src/lib.rs"));

use std::time::Duration;
use tokio::sync::Notify;
struct Handler;
impl EventHandler for Handler {}
impl EventAggregateHandler for Handler {
    fn on_event_handle(&self, _: HashSet<String>, _: HashSet<String>) {}
    fn on_error(&self, e: rspack_error::Error) { panic!("{e}"); }
}
/* MODE */

fn last_value(entries: &TimeInfoEntries, p: &InternedPath) -> &'static str {
    match entries.iter().rev().find(|(name, _)| name == &p.to_string_lossy()).map(|(_, v)| v) {
        Some(TimeInfoEntry::Null) => "null",
        Some(TimeInfoEntry::ExistenceOnlyTimeEntry) => "exists",
        None => "unlisted",
        v => panic!("unexpected timestamp {v:?}"),
    }
}

#[tokio::main(flavor = "current_thread")]
async fn main() {
    let root = tempfile::tempdir().unwrap();
    let path = InternedPath::from(root.path().join("optional"));
    let marker = InternedPath::from(root.path().join("entry.js"));
    std::fs::write(marker.as_path(), "export default 1").unwrap();
    std::fs::create_dir(path.as_path()).unwrap();
    let gate = Arc::new((AtomicBool::new(false), Notify::new(), Notify::new()));
    let hold = Arc::clone(&gate);
    let name = path.to_string_lossy().into_owned();
    let ignored = FsWatcherIgnored::Function(Arc::new(move |event| {
        let wait = event == name && hold.0.swap(false, Ordering::AcqRel);
        let hold = Arc::clone(&hold);
        Box::pin(async move {
            if wait {
                hold.1.notify_one();
                hold.2.notified().await;
            }
            false
        })
    }));
    let w = FsWatcher::new(Default::default(), ignored);
    w.watch((std::iter::once(marker), std::iter::empty()), (std::iter::empty(), std::iter::empty()),
        (std::iter::once(path.clone()), std::iter::empty()), SystemTime::now(), Box::new(Handler), Box::new(Handler)).await;
    let parent = directory_watcher::DirectoryWatcher::owner(&path).unwrap();
    tokio::time::timeout(Duration::from_secs(10), async {
        loop {
            if w.path_manager.watchers.get(&parent).is_some_and(|dw| dw.files.get(&path).is_some_and(|r|
                matches!(r.reported, time::ReportedBaseline::Directory(_)))) { break; }
            tokio::time::sleep(Duration::from_millis(5)).await;
        }
    }).await.expect("initial scan must discover the existing directory");
    gate.0.store(true, Ordering::Release);
    std::fs::remove_dir(path.as_path()).unwrap();
    tokio::time::timeout(Duration::from_secs(10), gate.1.notified()).await.expect("pending native event");
    std::fs::write(path.as_path(), b"new regular file").unwrap();
    let mut alias = path.as_os_str().to_owned();
    alias.push("/");
    let context = InternedPath::from(std::path::PathBuf::from(alias));
    let (files, dirs) = register_context_and_snapshot(&w, &path, &context).await;
    assert!(path.is_file() && !context.is_dir());
    assert!(!w.path_manager.watchers.get(&path).unwrap().exists_on_disk);
    let file = last_value(&files, &path);
    let directory = last_value(&dirs, &context);
    gate.2.notify_one();
    w.close().await.unwrap();
    println!(r#"{{"bare":"{file}","context":"{directory}"}}"#);
}
