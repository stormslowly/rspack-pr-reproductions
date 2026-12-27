use rspack_paths::{AssertUtf8, InternedPath};
use rspack_util::fx_hash::FxHashSet;
use rspack_watcher::{
    EventAggregateHandler, EventHandler, FsWatcher, FsWatcherIgnored, FsWatcherOptions,
};
use std::{
    fs,
    iter::{empty, once},
    sync::{Arc, Mutex},
    time::{Duration, SystemTime},
};
use tokio::{
    sync::Notify,
    time::{sleep, timeout},
};

#[derive(Clone, Default)]
struct Recorder(Arc<Mutex<Vec<String>>>);

impl Recorder {
    fn record(&self, kind: &str, path: &str) {
        self.0
            .lock()
            .unwrap()
            .push(format!("{kind}:{}", path.rsplit('/').next().unwrap()));
    }
    fn drain(&self, step: &str) {
        println!("{step} {:?}", std::mem::take(&mut *self.0.lock().unwrap()));
    }
}
impl EventAggregateHandler for Recorder {
    fn on_event_handle(&self, changed: FxHashSet<String>, deleted: FxHashSet<String>) {
        for p in changed {
            self.record("changed", &p);
        }
        for p in deleted {
            self.record("deleted", &p);
        }
    }
    fn on_error(&self, err: rspack_error::Error) {
        eprintln!("watcher error {err}");
        std::process::exit(1);
    }
}
impl EventHandler for Recorder {
    fn on_change(&self, path: String) -> rspack_error::Result<()> {
        self.record("change", &path);
        Ok(())
    }
    fn on_context_remove(&self, path: String) -> rspack_error::Result<()> {
        self.record("context_remove", &path);
        Ok(())
    }
    fn on_delete(&self, path: String) -> rspack_error::Result<()> {
        self.record("remove", &path);
        Ok(())
    }
}

#[tokio::main(flavor = "current_thread")]
async fn main() {
    use std::sync::atomic::{AtomicUsize, Ordering};

    let edit = std::env::args().nth(1).unwrap() == "edit";
    let temp = tempfile::tempdir().unwrap();
    let root = temp.path().canonicalize().unwrap().assert_utf8();
    let parent = InternedPath::from(root.join("parent"));
    fs::create_dir(&parent).unwrap();
    let file = parent.join("file.js");
    fs::write(&file, "old").unwrap();
    let old = SystemTime::now() - Duration::from_secs(60);
    fs::File::open(&file).unwrap().set_modified(old).unwrap();
    fs::File::open(&parent).unwrap().set_modified(old).unwrap();

    #[derive(Default)]
    struct Gates {
        calls: AtomicUsize,
        scanning: Notify,
        finish_scan: Notify,
        checking_edit: Notify,
        finish_edit: Notify,
        checking_removal: Notify,
    }
    let gates = Arc::new(Gates::default());
    let ignored = FsWatcherIgnored::Function(Arc::new({
        let gates = gates.clone();
        move |path| {
            let gates = gates.clone();
            Box::pin(async move {
                if path.ends_with("/file.js") {
                    match gates.calls.fetch_add(1, Ordering::SeqCst) {
                        0 => {
                            gates.scanning.notify_one();
                            gates.finish_scan.notified().await;
                        }
                        1 if edit => {
                            gates.checking_edit.notify_one();
                            gates.finish_edit.notified().await;
                        }
                        _ => gates.checking_removal.notify_one(),
                    }
                }
                false
            })
        }
    }));
    let watcher = FsWatcher::new(
        FsWatcherOptions {
            aggregate_timeout: Some(50),
            ..Default::default()
        },
        ignored,
    );
    let rec = Recorder::default();
    let watch = watcher.watch(
        (empty(), empty()),
        (once(parent.clone()), empty()),
        (empty(), empty()),
        SystemTime::now(),
        Box::new(rec.clone()),
        Box::new(rec.clone()),
    );
    let deadline = Duration::from_secs(5);
    let settle = Duration::from_millis(350);
    timeout(deadline, gates.scanning.notified())
        .await
        .expect("initial scan");
    if edit {
        fs::write(&file, "edited").unwrap();
        timeout(deadline, gates.checking_edit.notified())
            .await
            .expect("edit check");
    }
    fs::remove_file(&file).unwrap();
    sleep(Duration::from_millis(120)).await;
    gates.finish_edit.notify_one();
    timeout(deadline, gates.checking_removal.notified())
        .await
        .expect("second check");
    sleep(settle).await;
    rec.drain("live");
    gates.finish_scan.notify_one();
    timeout(deadline, watch).await.expect("finish scan");
    sleep(settle).await;
    rec.drain("settled");
    let tracked = || {
        watcher
            .collect_time_info_entries()
            .0
            .iter()
            .any(|(path, entry)| {
                path == file.as_str()
                    && matches!(entry, rspack_watcher::TimeInfoEntry::Entry { .. })
            })
    };
    assert!(!tracked());
    fs::write(&file, "new").unwrap();
    sleep(settle).await;
    assert!(tracked());
    rec.drain("recreate");
    watcher
        .watch(
            (empty(), empty()),
            (empty(), once(parent)),
            (empty(), empty()),
            SystemTime::now(),
            Box::new(rec.clone()),
            Box::new(rec.clone()),
        )
        .await;
    assert_eq!(watcher.index_sizes(), (0, 0));
    watcher.close().await.unwrap();
}
