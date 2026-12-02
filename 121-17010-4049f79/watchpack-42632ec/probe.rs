include!(concat!(env!("CARGO_MANIFEST_DIR"), "/src/lib.rs"));

use std::{fs, time::Duration};
use notify::{RecursiveMode, Watcher};
use tokio::sync::Notify;

#[derive(Default)]
struct Gate { armed: AtomicBool, entered: Notify, release: Notify }

fn filter(gate: &Arc<Gate>, middle: &InternedPath) -> FsWatcherIgnored {
    let gate = Arc::clone(gate);
    let key = middle.to_string_lossy().into_owned();
    let outer = middle.parent().unwrap().to_string_lossy().into_owned();
    FsWatcherIgnored::Function(Arc::new(move |name| {
        let gate = Arc::clone(&gate);
        let hold = (name == key || name == outer) && gate.armed.swap(false, Ordering::AcqRel);
        Box::pin(async move {
            if hold {
                gate.entered.notify_one();
                gate.release.notified().await;
            }
            false
        })
    }))
}

/* MODE */

fn reports_present(state: &State, leaf: &InternedPath) -> bool {
    state.collect_time_info_entries().1.iter().any(|(p, v)|
        p == &leaf.to_string_lossy() && matches!(v, TimeInfoEntry::OnlySafeTimeEntry { .. }))
}

async fn observe(early: bool) -> String {
    let temp = tempfile::tempdir().unwrap();
    let outer = InternedPath::from(temp.path().join("templates"));
    let middle = InternedPath::from(outer.join("package"));
    let leaf = InternedPath::from(middle.join("locales"));
    let store_dir = temp.path().join("workspace-package");
    fs::create_dir(outer.as_path()).unwrap();
    fs::create_dir_all(store_dir.join("locales")).unwrap();
    std::os::unix::fs::symlink(&store_dir, middle.as_path()).unwrap();
    let gate = Arc::new(Gate::default());
    let dirs = vec![outer.clone(), leaf.clone()];
    let paths = paths::PathManager::new(filter(&gate, &middle));
    paths.update_with_start_time(Default::default(), (dirs.clone(), vec![]), Default::default(), SystemTime::now()).await.unwrap();
    paths.scan_contexts(SystemTime::now()).await;
    let state = bind(paths, dirs, filter(&gate, &middle)).await;
    assert!(reports_present(&state, &leaf));
    fs::remove_file(middle.as_path()).unwrap();
    fs::rename(&store_dir, middle.as_path()).unwrap();

    // Deliver a genuine Linux removal to the state tracking the directory.
    let (tx, mut rx) = tokio::sync::mpsc::unbounded_channel();
    let expected_path = leaf.as_path().to_owned();
    let mut disk = notify::recommended_watcher(move |ev: notify::Result<notify::Event>| {
        let ev = ev.unwrap();
        if matches!(ev.kind, notify::EventKind::Remove(_)) && ev.paths.contains(&expected_path) {
            let _ = tx.send(());
        }
    }).unwrap();
    disk.watch(middle.as_path(), RecursiveMode::NonRecursive).unwrap();
    let mut delete = async || {
        fs::remove_dir(leaf.as_path()).unwrap();
        tokio::time::timeout(Duration::from_secs(5), rx.recv()).await.unwrap().unwrap();
        process_remove(&state, &leaf);
    };
    if early { delete().await; }
    gate.armed.store(true, Ordering::Release);
    let withdrawal = update(&state, vec![leaf.clone()]);
    tokio::pin!(withdrawal);
    let waited = tokio::select! {
        biased;
        _ = &mut withdrawal => false,
        _ = gate.entered.notified() => true,
    };
    if !early { delete().await; }
    assert!(!leaf.exists());
    let after_removal = reports_present(&state, &leaf);
    if waited {
        gate.release.notify_one();
        withdrawal.await;
    }
    let after_update = reports_present(&state, &leaf);
    update(&state, vec![]).await;
    let idle = reports_present(&state, &leaf);
    assert!(reports_present(&state, &outer) && !leaf.exists());
    format!(r#"{{"waited":{waited},"afterRemoval":{after_removal},"afterUpdate":{after_update},"idle":{idle}}}"#)
}

#[tokio::main(flavor = "current_thread")]
async fn main() {
    let early = observe(true).await;
    let concurrent = observe(false).await;
    println!(r#"{{"early":{early},"concurrent":{concurrent}}}"#);
}
