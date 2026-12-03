include!(concat!(env!("CARGO_MANIFEST_DIR"), "/src/lib.rs"));

use std::{fs, sync::atomic::AtomicUsize, time::Duration};
use notify::{RecommendedWatcher, RecursiveMode, Watcher};
use tokio::sync::Notify;

/* MODE */

#[derive(Default)]
struct Gate { entered: Notify, release: Notify }

fn start_scan(s: &Arc<State>, path: &InternedPath) -> tokio::task::JoinHandle<()> {
    let state = Arc::clone(s);
    let path = path.clone();
    tokio::spawn(async move { scan_root(&state, &path).await })
}

fn exists(s: &State, path: &InternedPath) -> bool {
    let (_, dirs) = s.collect_time_info_entries();
    dirs.iter().any(|(name, entry)| name == &path.to_string_lossy() && matches!(entry, TimeInfoEntry::OnlySafeTimeEntry { .. }))
}

async fn trial(retired_first: bool) -> bool {
    let temp = tempfile::tempdir().unwrap();
    let root = InternedPath::from(temp.path());
    let marker = root.join("scan-marker");
    fs::write(&marker, b"ready").unwrap();
    let leaf = InternedPath::from(root.join("live-child"));
    let gates = Arc::new([Gate::default(), Gate::default()]);
    let callback_gates = Arc::clone(&gates);
    let calls = AtomicUsize::new(0);
    let predicate = FsWatcherIgnored::Function(Arc::new(move |candidate| {
        let slot = (std::path::Path::new(&candidate) == marker).then(|| calls.fetch_add(1, Ordering::AcqRel));
        let gates = Arc::clone(&callback_gates);
        Box::pin(async move {
            if let Some(i) = slot.filter(|&i| i < 2) {
                gates[i].entered.notify_one();
                gates[i].release.notified().await;
            }
            false
        })
    }));
    let state = Arc::new(init(predicate));
    let add = || (vec![root.clone()], vec![]);
    update(&state, add()).await;
    let first = start_scan(&state, &root);
    gates[0].entered.notified().await;
    update(&state, (vec![], vec![root.clone()])).await;
    update(&state, add()).await;
    let second = start_scan(&state, &root);
    gates[1].entered.notified().await;
    let (tx, mut rx) = mpsc::unbounded_channel();
    let expected = leaf.as_path().to_owned();
    let mut disk: RecommendedWatcher = notify::recommended_watcher(move |event: notify::Result<notify::Event>| {
        let event = event.unwrap();
        if matches!(event.kind, notify::EventKind::Create(_)) && event.paths.contains(&expected) {
            let _ = tx.send(());
        }
    }).unwrap();
    disk.watch(root.as_path(), RecursiveMode::NonRecursive).unwrap();
    fs::create_dir(leaf.as_path()).unwrap();
    rx.recv().await.unwrap();
    created(&state, &leaf).await;
    assert!(exists(&state, &leaf), "the replacement registration saw the live creation");
    let (a, b) = if retired_first { ((0, first), (1, second)) } else { ((1, second), (0, first)) };
    if retired_first { inspect_inflight(&state, &root, &leaf); }
    gates[a.0].release.notify_one();
    a.1.await.unwrap();
    if retired_first { inspect_inflight(&state, &root, &leaf); }
    gates[b.0].release.notify_one();
    b.1.await.unwrap();
    assert!(leaf.is_dir());
    exists(&state, &leaf)
}

#[tokio::main(flavor = "current_thread")]
async fn main() {
    let result = tokio::time::timeout(Duration::from_secs(15), async { (trial(true).await, trial(false).await) })
        .await.expect("two registrations and the real create event must complete");
    println!(r#"{{"retiredFirst":{},"replacementFirst":{}}}"#, result.0, result.1);
}
