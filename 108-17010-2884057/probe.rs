include!(concat!(env!("CARGO_MANIFEST_DIR"), "/src/lib.rs"));

use std::{fs, time::Duration};
type Diff = (Vec<InternedPath>, Vec<InternedPath>);

/* MODE */

fn write_version(path: &InternedPath, contents: &[u8], seconds: u64) {
    fs::write(path.as_path(), contents).unwrap();
    fs::File::open(path.as_path()).unwrap()
        .set_modified(SystemTime::UNIX_EPOCH + Duration::from_secs(seconds)).unwrap();
}

fn reported(state: &State, file: &InternedPath) -> u64 {
    let dir = directory_watcher::DirectoryWatcher::owner(file).unwrap();
    let dw = manager(state).get(&dir).unwrap();
    match dw.files[file].reported {
        time::ReportedBaseline::Present(t) => t.duration_since(SystemTime::UNIX_EPOCH).unwrap().as_secs(),
        _ => panic!("expected a reported mtime"),
    }
}

async fn handoff(retire_together: bool) -> String {
    let temp = tempfile::tempdir().unwrap();
    let dir = InternedPath::from(temp.path());
    let file = InternedPath::from(temp.path().join("optional.js"));
    write_version(&file, b"first", 1_600_000_000);
    let state = State::default();
    let add = || (vec![file.clone()], vec![]);
    let remove = || (vec![], vec![file.clone()]);
    update(&state, add(), (vec![dir.clone()], vec![]), add()).await;
    // Record the real directory member through the same manager the context scan writes to.
    manager(&state).record_context_file(&file, time::disk_mtime(&file), true, true);
    update(&state, remove(), Default::default(), Default::default()).await;
    let before = reported(&state, &file);
    write_version(&file, b"second", 1_600_000_060);
    let removed_contexts = if retire_together { vec![dir.clone()] } else { vec![] };
    update(&state, add(), (vec![], removed_contexts), remove()).await;
    if !retire_together {
        update(&state, Default::default(), (vec![], vec![dir.clone()]), Default::default()).await;
    }
    assert!(!manager(&state).get(&dir).unwrap().has_explicit_directory_sub());
    let after = reported(&state, &file);

    // Give the existing event filter the very same record returned by the update.
    let filter = paths::PathManager::default();
    filter.update_with_start_time(add(), Default::default(), Default::default(), SystemTime::now()).await.unwrap();
    let (key, dw) = manager(&state).directories.remove(&dir).unwrap();
    filter.watchers.directories.insert(key, dw);
    let changed = filter.has_mtime_changed(&file);
    format!(r#"{{"before":{before},"after":{after},"changed":{changed}}}"#)
}

#[tokio::main(flavor = "current_thread")]
async fn main() {
    let later = handoff(false).await;
    let together = handoff(true).await;
    println!(r#"{{"retireLater":{later},"retireTogether":{together}}}"#);
}
