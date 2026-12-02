include!(concat!(env!("CARGO_MANIFEST_DIR"), "/src/lib.rs"));

/* MODE */

fn file_time(state: &State, file: &InternedPath) -> Option<u64> {
    let (files, _) = state.collect_time_info_entries();
    files.into_iter().find(|(name, _)| name == &file.to_string_lossy()).map(|(_, value)| match value {
        TimeInfoEntry::Entry { timestamp, .. } => timestamp,
        other => panic!("unexpected file entry {other:?}"),
    })
}

async fn observe(materialize: bool) -> (u64, String) {
    let temp = tempfile::tempdir().unwrap();
    let parent = InternedPath::from(temp.path().join("templates"));
    let link = InternedPath::from(parent.join("current"));
    let target = temp.path().join("shared");
    std::fs::create_dir(&target).unwrap();
    std::fs::create_dir(parent.as_path()).unwrap();
    std::os::unix::fs::symlink(&target, link.as_path()).unwrap();
    let file = InternedPath::from(link.join("theme.txt"));
    std::fs::write(file.as_path(), b"theme").unwrap();
    std::fs::File::open(file.as_path()).unwrap().set_modified(
        SystemTime::UNIX_EPOCH + std::time::Duration::from_millis(1_600_000_000_125)
    ).unwrap();

    let dirs = vec![parent, link.clone()];
    let paths = paths::PathManager::default();
    paths.update_with_start_time(Default::default(), (dirs.clone(), vec![]), Default::default(), SystemTime::now()).await.unwrap();
    paths.scan_contexts(SystemTime::now()).await;
    let state = bind(paths, dirs).await;
    let before = file_time(&state, &file).expect("explicit link context scanned its child");
    if materialize {
        std::fs::remove_file(link.as_path()).unwrap();
        std::fs::rename(&target, link.as_path()).unwrap();
        assert!(!link.is_symlink());
    }
    withdraw(&state, link).await;
    assert_eq!(std::fs::read(file.as_path()).unwrap(), b"theme");
    let after = file_time(&state, &file).map_or_else(|| "null".into(), |t| t.to_string());
    (before, after)
}

#[tokio::main(flavor = "current_thread")]
async fn main() {
    let (before, unchanged_link) = observe(false).await;
    let (same_start, directory) = observe(true).await;
    assert_eq!(before, same_start);
    println!(r#"{{"before":{before},"keptLink":{unchanged_link},"materialized":{directory}}}"#);
}
