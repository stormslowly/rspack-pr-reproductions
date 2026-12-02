include!(concat!(env!("CARGO_MANIFEST_DIR"), "/src/lib.rs"));

use std::{fs, time::Duration};
const INITIAL: u64 = 1_600_000_000_123;
const REPLACEMENT: u64 = 1_600_000_060_123;

/* MODE */

fn stamp(file: &InternedPath, contents: &[u8], ms: u64) {
    fs::write(file.as_path(), contents).unwrap();
    fs::File::open(file.as_path()).unwrap()
        .set_modified(SystemTime::UNIX_EPOCH + Duration::from_millis(ms)).unwrap();
}

fn entry(rows: &TimeInfoEntries, file: &InternedPath) -> Option<(u64, u64)> {
    rows.iter().find(|(p, _)| p == &file.to_string_lossy()).map(|(_, e)| match e {
        TimeInfoEntry::Entry { timestamp, safe_time, .. } => (*timestamp, *safe_time),
        other => panic!("unexpected file row {other:?}"),
    })
}

fn classify(rows: &TimeInfoEntries, file: &InternedPath, observed: u64) -> &'static str {
    match entry(rows, file) {
        None => "absent",
        Some((REPLACEMENT, time)) if time == observed => "observed",
        Some((REPLACEMENT, time)) if (REPLACEMENT..=REPLACEMENT + 2000).contains(&time) => "disk",
        other => panic!("unexpected time {other:?}, observed {observed}"),
    }
}

async fn observe(grandparent: bool) -> String {
    let temp = tempfile::tempdir().unwrap();
    let outer = InternedPath::from(temp.path());
    let parent = InternedPath::from(outer.join("templates"));
    let inner = InternedPath::from(parent.join("mobile"));
    let file = InternedPath::from(inner.join("entry.js"));
    fs::create_dir_all(inner.as_path()).unwrap();
    stamp(&file, b"old", REPLACEMENT);
    let paths = paths::PathManager::default();
    paths.update_with_start_time(Default::default(), (vec![inner.clone()], vec![]), Default::default(), SystemTime::now()).await.unwrap();
    paths.scan_contexts(SystemTime::now()).await;
    stamp(&file, b"intermediate", INITIAL);
    assert!(paths.set_context_entry(&file, false).await);
    stamp(&file, b"new", REPLACEMENT);
    assert!(paths.set_context_entry(&file, false).await);
    paths.set_last_watch_events(&file);
    let (mtime, observed) = entry(&paths.collect_time_info_entries().0, &file).unwrap();
    assert_eq!(mtime, REPLACEMENT);
    assert!(observed > REPLACEMENT + 2000);
    let next = if grandparent { outer } else { parent };
    let (during, after) = expand(&paths, inner, next).await;
    assert_eq!(fs::read(file.as_path()).unwrap(), b"new");
    if grandparent {
        eprintln!("grandparent: observed={observed}, during={:?}, after={:?}", entry(&during, &file), entry(&after, &file));
    }
    format!(r#"{{"during":"{}","after":"{}"}}"#, classify(&during, &file, observed), classify(&after, &file, observed))
}

#[tokio::main(flavor = "current_thread")]
async fn main() {
    let parent = observe(false).await;
    let grandparent = observe(true).await;
    println!(r#"{{"parent":{parent},"grandparent":{grandparent}}}"#);
}
