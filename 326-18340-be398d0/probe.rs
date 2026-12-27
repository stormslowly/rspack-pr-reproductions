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
    use std::sync::atomic::{AtomicBool, Ordering};
    let mode = std::env::args().nth(1).unwrap();
    let gated = mode == "delay";
    let native = mode == "native";
    let temp = tempfile::tempdir().unwrap();
    let root = temp.path().canonicalize().unwrap().assert_utf8();
    let parent = root.join("src");
    fs::create_dir(&parent).unwrap();
    let path = InternedPath::from(parent.join("config"));
    let armed = Arc::new(AtomicBool::new(false));
    let entered = Arc::new(Notify::new());
    let release = Arc::new(Notify::new());
    let ignored = FsWatcherIgnored::Function(Arc::new({
        let armed = armed.clone();
        let entered = entered.clone();
        let release = release.clone();
        move |name| {
            let block = name.ends_with("/config") && armed.swap(false, Ordering::SeqCst);
            let entered = entered.clone();
            let release = release.clone();
            Box::pin(async move {
                if block {
                    entered.notify_one();
                    release.notified().await;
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
        if native {
            FsWatcherIgnored::None
        } else {
            ignored
        },
    );
    let rec = Recorder::default();
    watcher
        .watch(
            (empty(), empty()),
            (empty(), empty()),
            (once(path.clone()), empty()),
            SystemTime::now(),
            Box::new(rec.clone()),
            Box::new(rec.clone()),
        )
        .await;
    let settle = Duration::from_millis(if native { 1800 } else { 500 });
    if native {
        sleep(Duration::from_millis(500)).await;
    }
    fs::write(&path, "file").unwrap();
    sleep(settle).await;
    rec.drain("initial");
    if gated {
        armed.store(true, Ordering::SeqCst);
        fs::write(&path, "edited").unwrap();
        timeout(Duration::from_secs(4), entered.notified())
            .await
            .expect("edit");
    }
    fs::remove_file(&path).unwrap();
    fs::create_dir(&path).unwrap();
    if gated {
        sleep(settle).await;
        release.notify_one();
    }
    sleep(settle).await;
    rec.drain("swap");
    let (files, _) = watcher.collect_time_info_entries();
    assert!(files.iter().any(|(p, e)| p == path.as_str()
        && matches!(e, rspack_watcher::TimeInfoEntry::ExistenceOnlyTimeEntry)));
    fs::remove_dir(&path).unwrap();
    sleep(settle).await;
    rec.drain("remove");
    watcher
        .watch(
            (empty(), empty()),
            (empty(), empty()),
            (empty(), once(path)),
            SystemTime::now(),
            Box::new(rec.clone()),
            Box::new(rec.clone()),
        )
        .await;
    assert_eq!(watcher.index_sizes(), (0, 0));
    watcher.close().await.unwrap();
}
