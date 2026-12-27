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
    let temp = tempfile::tempdir().unwrap();
    let root = temp.path().canonicalize().unwrap().assert_utf8();
    let parent = InternedPath::from(root.join("parent"));
    let child = InternedPath::from(parent.join("child"));
    fs::create_dir_all(&child).unwrap();
    let stage = root.join("stage");
    fs::create_dir(&stage).unwrap();
    let old = SystemTime::now() - Duration::from_secs(60);
    fs::File::open(&stage).unwrap().set_modified(old).unwrap();
    fs::write(parent.join("gate"), "").unwrap();
    let scanning = Arc::new(Notify::new());
    let scan_started = scanning.clone();
    let scan_gate = Arc::new(tokio::sync::Semaphore::new(0));
    let scan_release = scan_gate.clone();
    let armed = Arc::new(AtomicBool::new(false));
    let hold = armed.clone();
    let entered = Arc::new(Notify::new());
    let signal = entered.clone();
    let gate = Arc::new(Notify::new());
    let release = gate.clone();
    let ignored = FsWatcherIgnored::Function(Arc::new(move |path| {
        let scan_gate = scan_gate.clone();
        let scanning = scanning.clone();
        let block = path.ends_with("/child") && hold.swap(false, Ordering::SeqCst);
        let gate = gate.clone();
        let signal = signal.clone();
        Box::pin(async move {
            if path.ends_with("/gate") {
                scanning.notify_one();
                let _permit = scan_gate.acquire().await.unwrap();
            }
            if block {
                signal.notify_one();
                gate.notified().await;
            }
            false
        })
    }));
    let watcher = FsWatcher::new(
        FsWatcherOptions {
            follow_symlinks: false,
            aggregate_timeout: Some(50),
            ..Default::default()
        },
        ignored,
    );
    let rec = Recorder::default();
    let mut watch = watcher.watch(
        (once(child.clone()), empty()),
        (once(parent.clone()), empty()),
        (empty(), empty()),
        SystemTime::now(),
        Box::new(rec.clone()),
        Box::new(rec.clone()),
    );
    timeout(Duration::from_secs(5), scan_started.notified())
        .await
        .expect("initial scan");
    let during = std::env::args().nth(1).unwrap() == "during";
    if !during {
        scan_release.add_permits(1);
        timeout(Duration::from_secs(5), &mut watch)
            .await
            .expect("finish registration before replacement");
    }
    let quiet = Duration::from_millis(350);
    sleep(quiet).await;
    fs::File::open(&child).unwrap().set_modified(old).unwrap();
    sleep(quiet).await;
    rec.drain("initial");
    let held = fs::File::open(&child).unwrap();
    armed.store(true, Ordering::SeqCst);
    fs::remove_dir(&child).unwrap();
    timeout(Duration::from_secs(3), entered.notified())
        .await
        .expect("entry check");
    sleep(Duration::from_millis(120)).await;
    rec.drain("early");
    fs::rename(&stage, &child).unwrap();
    release.notify_one();
    sleep(quiet).await;

    drop(held);
    sleep(quiet).await;
    rec.drain("late");
    if during {
        scan_release.add_permits(1);
        timeout(Duration::from_secs(5), watch)
            .await
            .expect("finish registration after replacement");
    }
    sleep(quiet).await;
    rec.drain("settled");
    fs::write(child.join("file.js"), "ok").unwrap();
    sleep(quiet).await;
    rec.drain("edit");
    watcher
        .watch(
            (empty(), once(child)),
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
