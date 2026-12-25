use notify::{
    Event, EventKind,
    event::{CreateKind, MetadataKind, ModifyKind},
};
use rspack_paths::{AssertUtf8, InternedPath};
use rspack_watcher::{TimeInfoEntry, testing::DirectoryAnalyzer};
use std::{
    fs,
    os::unix::fs::PermissionsExt,
    time::{Duration, SystemTime},
};
use tokio::time::timeout;

#[tokio::main(flavor = "current_thread")]
async fn main() {
    let tmp = tempfile::tempdir().unwrap();
    let generated = tmp
        .path()
        .canonicalize()
        .unwrap()
        .assert_utf8()
        .join("generated");
    let pre = generated.join("pre.js");
    let mut watcher = DirectoryAnalyzer::default();
    watcher
        .register_and_scan_context(InternedPath::from(&generated), SystemTime::now())
        .await
        .unwrap();
    fs::create_dir(&generated).unwrap();
    fs::write(&pre, "existing").unwrap();
    fs::set_permissions(&generated, fs::Permissions::from_mode(0o111)).unwrap();
    assert_eq!(
        fs::read_dir(&generated).unwrap_err().kind(),
        std::io::ErrorKind::PermissionDenied
    );
    let wait = Duration::from_secs(5);
    watcher.on_native_event(
        Event::new(EventKind::Create(CreateKind::Folder))
            .add_path(generated.as_std_path().to_owned()),
    );
    timeout(wait, watcher.next_event_batch()).await.unwrap();
    let present = |w: &DirectoryAnalyzer| {
        w.collect_time_info_entries()
            .0
            .iter()
            .any(|(p, e)| p == pre.as_str() && matches!(e, TimeInfoEntry::Entry { .. }))
    };
    assert!(!present(&watcher));
    fs::set_permissions(&generated, fs::Permissions::from_mode(0o700)).unwrap();
    watcher.on_native_event(
        Event::new(EventKind::Modify(ModifyKind::Metadata(
            MetadataKind::Permissions,
        )))
        .add_path(generated.as_std_path().to_owned()),
    );
    for i in 1..=2 {
        let batch = timeout(wait, watcher.next_event_batch()).await.unwrap();
        let reported = batch
            .raw
            .iter()
            .any(|(p, _)| p == &InternedPath::from(&pre));
        println!("batch={i} pre.js={reported} snapshot={}", present(&watcher));
        if reported {
            break;
        }
    }
    assert!(present(&watcher));
}
