include!(concat!(env!("CARGO_MANIFEST_DIR"), "/src/lib.rs"));

struct Handler;
impl EventHandler for Handler {}
impl EventAggregateHandler for Handler {
    fn on_event_handle(&self, _: HashSet<String>, _: HashSet<String>) {}
    fn on_error(&self, e: rspack_error::Error) { panic!("{e}"); }
}

/* MODE */

fn exists(rows: &TimeInfoEntries, path: &InternedPath) -> bool {
    rows.iter().any(|(name, value)| name == &path.to_string_lossy() && value == &TimeInfoEntry::ExistenceOnlyTimeEntry)
}

async fn observe(trailing: bool) -> bool {
    let temp = tempfile::tempdir().unwrap();
    let bare = InternedPath::from(temp.path().join("locales"));
    std::fs::create_dir(bare.as_path()).unwrap();
    let mut spelling = bare.as_os_str().to_owned();
    if trailing { spelling.push("/"); }
    let context = InternedPath::from(std::path::PathBuf::from(spelling));
    assert_eq!(bare == context, !trailing);
    let watcher = FsWatcher::new(Default::default(), Default::default());
    watcher.watch(
        (std::iter::empty(), std::iter::empty()),
        (std::iter::once(context.clone()), std::iter::empty()),
        (std::iter::once(bare.clone()), std::iter::empty()),
        SystemTime::now(), Box::new(Handler), Box::new(Handler),
    ).await;
    // Wait for the real startup scan to record the missing candidate as a directory.
    let parent = directory_watcher::DirectoryWatcher::owner(&bare).unwrap();
    tokio::time::timeout(std::time::Duration::from_secs(10), async {
        loop {
            let observed = watcher.path_manager.watchers.get(&parent).is_some_and(|dw| {
                dw.files.get(&bare).is_some_and(|r| matches!(r.reported, time::ReportedBaseline::Directory(_)))
            });
            if observed { break; }
            tokio::time::sleep(std::time::Duration::from_millis(5)).await;
        }
    }).await.expect("initial directory observation");
    let (files, dirs) = snapshot(&watcher);
    assert!(exists(&files, &context));
    assert!(dirs.iter().any(|(name, _)| name == &context.to_string_lossy()));
    let has_bare_record = exists(&files, &bare);
    assert_eq!(files.iter().any(|(name, _)| name == &bare.to_string_lossy()), has_bare_record);
    watcher.close().await.unwrap();
    has_bare_record
}

#[tokio::main(flavor = "current_thread")]
async fn main() {
    let matching = observe(false).await;
    let trailing = observe(true).await;
    println!(r#"{{"matching":{matching},"trailing":{trailing}}}"#);
}
