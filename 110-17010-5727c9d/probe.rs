include!(concat!(env!("CARGO_MANIFEST_DIR"), "/src/lib.rs"));

type Diff = (Vec<InternedPath>, Vec<InternedPath>);
/* MODE */

async fn snapshot(same_batch: bool) -> String {
    let temp = tempfile::tempdir().unwrap();
    let file = InternedPath::from(temp.path().join("optional.js"));
    std::fs::write(file.as_path(), "export default 1").unwrap();
    let fixed = SystemTime::UNIX_EPOCH + std::time::Duration::from_millis(1_600_000_000_125);
    std::fs::File::open(file.as_path()).unwrap().set_modified(fixed).unwrap();
    let state = State::default();
    let add = || (vec![file.clone()], vec![]);
    let remove = || (vec![], vec![file.clone()]);
    update(&state, add(), Default::default()).await;
    std::fs::remove_file(file.as_path()).unwrap();
    if same_batch {
        update(&state, remove(), add()).await;
    } else {
        update(&state, remove(), Default::default()).await;
        update(&state, Default::default(), add()).await;
    }
    assert!(!file.exists());
    let (files, _) = state.collect_time_info_entries();
    let mut rows = files.iter().filter(|(name, _)| name == &file.to_string_lossy());
    let row = &rows.next().expect("registered missing path").1;
    assert!(rows.next().is_none());
    match row {
        TimeInfoEntry::Entry { timestamp, .. } => timestamp.to_string(),
        TimeInfoEntry::Null => "null".into(),
        other => panic!("unexpected time entry {other:?}"),
    }
}

#[tokio::main(flavor = "current_thread")]
async fn main() {
    let together = snapshot(true).await;
    let separate = snapshot(false).await;
    println!(r#"{{"together":{together},"separate":{separate}}}"#);
}
