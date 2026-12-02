include!(concat!(env!("CARGO_MANIFEST_DIR"), "/src/lib.rs"));

/* MODE */

fn member_time(state: &State, inner: &InternedPath, file: &InternedPath) -> Option<u64> {
    let (files, dirs) = state.collect_time_info_entries();
    assert!(dirs.iter().any(|(name, value)| name == &inner.to_string_lossy() && matches!(value, TimeInfoEntry::OnlySafeTimeEntry { .. })));
    files.into_iter().find(|(name, _)| name == &file.to_string_lossy()).map(|(_, value)| match value {
        TimeInfoEntry::Entry { timestamp, .. } => timestamp,
        v => panic!("unexpected member row {v:?}"),
    })
}

async fn observe(use_link: bool) -> String {
    let temp = tempfile::tempdir().unwrap();
    let outer = InternedPath::from(temp.path().join("templates"));
    let middle = InternedPath::from(outer.join("package"));
    let inner = InternedPath::from(middle.join("locales"));
    let file = InternedPath::from(inner.join("en.txt"));
    std::fs::create_dir_all(inner.as_path()).unwrap();
    std::fs::write(file.as_path(), "hello").unwrap();
    std::fs::File::open(file.as_path()).unwrap().set_modified(
        SystemTime::UNIX_EPOCH + std::time::Duration::from_millis(1_600_000_000_125)
    ).unwrap();
    let dirs = vec![outer, middle.clone(), inner.clone()];
    let paths = paths::PathManager::default();
    paths.update_with_start_time(Default::default(), (dirs.clone(), vec![]), Default::default(), SystemTime::now()).await.unwrap();
    paths.scan_contexts(SystemTime::now()).await;
    let state = bind(paths, dirs).await;
    assert_eq!(member_time(&state, &inner, &file), Some(1_600_000_000_125));
    if use_link {
        let target = temp.path().join("workspace-package");
        std::fs::rename(middle.as_path(), &target).unwrap();
        std::os::unix::fs::symlink(target, middle.as_path()).unwrap();
    }
    withdraw(&state, middle).await;
    assert_eq!(std::fs::read_to_string(file.as_path()).unwrap(), "hello");
    member_time(&state, &inner, &file).map_or_else(|| "null".into(), |v| v.to_string())
}

#[tokio::main(flavor = "current_thread")]
async fn main() {
    let regular = observe(false).await;
    let linked = observe(true).await;
    println!(r#"{{"directory":{regular},"link":{linked}}}"#);
}
