include!(concat!(env!("CARGO_MANIFEST_DIR"), "/src/lib.rs"));

use std::fs;
type Diff = (Vec<InternedPath>, Vec<InternedPath>);

/* MODE */

fn timestamp(state: &State, file: &InternedPath) -> String {
    let (entries, _) = state.collect_time_info_entries();
    let mut rows = entries.iter().filter(|(name, _)| name == &file.to_string_lossy());
    let (_, entry) = rows.next().expect("the missing subscription is still registered");
    assert!(rows.all(|(_, other)| other == entry));
    match entry {
        TimeInfoEntry::Entry { timestamp, .. } => timestamp.to_string(),
        TimeInfoEntry::Null => "null".into(),
        other => panic!("unexpected entry {other:?}"),
    }
}

#[tokio::main(flavor = "current_thread")]
async fn main() {
    let temp = tempfile::tempdir().unwrap();
    let templates = temp.path().join("templates");
    let workspace = temp.path().join("workspace-package");
    fs::create_dir(&templates).unwrap();
    fs::create_dir(&workspace).unwrap();
    std::os::unix::fs::symlink(&workspace, templates.join("pkg")).unwrap();
    let link = InternedPath::from(templates.join("pkg"));
    let file = InternedPath::from(templates.join("pkg/theme"));
    fs::write(file.as_path(), b"workspace theme").unwrap();
    fs::File::open(file.as_path()).unwrap().set_modified(
        SystemTime::UNIX_EPOCH + std::time::Duration::from_millis(1_600_000_000_125)
    ).unwrap();
    let state = State::default();
    let add = || (vec![file.clone()], vec![]);
    let context = InternedPath::from(templates);
    update(&state, add(), (vec![context.clone()], vec![]), add()).await;
    scan_link(&state, &link).await;
    assert!(manager(&state).get(&context).unwrap().context_files.contains(&link));
    assert!(!manager(&state).get(&link).unwrap().context_files.contains(&file));
    let before = timestamp(&state, &file);
    update(&state, (vec![], vec![file.clone()]), Default::default(), Default::default()).await;
    let retained = timestamp(&state, &file);
    let present = file.is_file();
    println!(r#"{{"before":{before},"retained":{retained},"fileOnDisk":{present}}}"#);
}
