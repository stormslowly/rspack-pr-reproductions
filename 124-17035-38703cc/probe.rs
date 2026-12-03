include!(concat!(env!("CARGO_MANIFEST_DIR"), "/src/lib.rs"));
use std::{fs, time::Duration};

/* MODE */

#[tokio::main(flavor = "current_thread")]
async fn main() {
    let temp = tempfile::tempdir().unwrap();
    let root = InternedPath::from(temp.path());
    let optional = InternedPath::from(root.join("optional.js"));
    let marker = InternedPath::from(root.join("marker.js"));
    fs::write(optional.as_path(), b"optional").unwrap();
    fs::File::open(optional.as_path()).unwrap()
        .set_modified(SystemTime::UNIX_EPOCH + Duration::from_secs(1_600_000_000)).unwrap();
    let start = SystemTime::now();
    let state = register(&root, &optional, start).await;
    let count = |events: &[InternedPath]| events.iter().filter(|p| *p == &optional).count();
    let initial = count(&pass(&state, &root, true, start).await);
    let (files, _) = state.collect_time_info_entries();
    assert!(files.iter().any(|(name, e)| name == &optional.to_string_lossy() && matches!(e, TimeInfoEntry::Entry { timestamp: 1_600_000_000_000, .. })));
    let first = count(&pass(&state, &root, false, start).await);
    fs::write(marker.as_path(), b"change").unwrap();
    let repeat = pass(&state, &root, false, start).await;
    let second = count(&repeat);
    let changed = repeat.contains(&marker);
    println!(r#"{{"initial":{initial},"firstRescan":{first},"secondRescan":{second},"markerChanged":{changed}}}"#);
}
