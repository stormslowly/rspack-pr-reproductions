include!(concat!(env!("CARGO_MANIFEST_DIR"), "/src/lib.rs"));

/* MODE */

fn file_entry(state: &State, link: &InternedPath) -> String {
    let (files, dirs) = state.collect_time_info_entries();
    let name = link.to_string_lossy();
    assert!(dirs.iter().any(|(p, v)| p == &name && *v == TimeInfoEntry::Null));
    match &files.iter().rev().find(|(p, _)| p == &name).unwrap().1 {
        TimeInfoEntry::Null => "null".into(),
        TimeInfoEntry::Entry { timestamp, .. } => timestamp.to_string(),
        entry => panic!("unexpected file entry {entry:?}"),
    }
}

#[tokio::main(flavor = "current_thread")]
async fn main() {
    use std::{fs, process::Command, time::Duration};
    let temp = tempfile::tempdir().unwrap();
    let target = temp.path().join("source");
    let link = InternedPath::from(temp.path().join("current"));
    fs::create_dir(&target).unwrap();
    std::os::unix::fs::symlink(&target, link.as_path()).unwrap();
    assert!(Command::new("touch").args(["-h", "-d", "@1600000000.125"])
        .arg(link.as_path()).status().unwrap().success());
    let state = State::default();
    register(&state, &link).await;
    fs::remove_file(link.as_path()).unwrap();
    delete(&state, &link);
    let missing = file_entry(&state, &link);
    fs::write(link.as_path(), b"replacement").unwrap();
    let replacement_mtime = SystemTime::UNIX_EPOCH + Duration::from_millis(1_700_000_000_125);
    fs::File::open(link.as_path()).unwrap().set_modified(replacement_mtime).unwrap();
    assert_eq!(fs::metadata(link.as_path()).unwrap().modified().unwrap(), replacement_mtime);
    let replacement = file_entry(&state, &link);
    println!(r#"{{"missing":"{missing}","replacement":"{replacement}"}}"#);
}
