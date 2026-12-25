use rspack_paths::{AssertUtf8, InternedPath};
use rspack_util::fx_hash::FxHashSet;
use rspack_watcher::{
    EventAggregateHandler, EventHandler, FsWatcher, FsWatcherIgnored, FsWatcherOptions,
    TimeInfoEntry,
};
use std::{
    fs,
    iter::{empty, once},
    sync::{Arc, Mutex},
    time::{Duration, SystemTime},
};
use tokio::{
    sync::{Notify, RwLock},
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
    fn on_delete(&self, path: String) -> rspack_error::Result<()> {
        self.record("remove", &path);
        Ok(())
    }
}

#[tokio::main(flavor = "current_thread")]
async fn main() {
    let tmp = tempfile::tempdir().unwrap();
    let root = tmp.path().canonicalize().unwrap().assert_utf8();
    let old = root.join("old");
    let staged = root.join("stage");
    let ctx = root.join("parent/ctx");
    let sub = ctx.join("sub");
    fs::create_dir_all(&sub).unwrap();
    fs::create_dir_all(staged.join("sub")).unwrap();
    fs::write(sub.join("old.js"), "old").unwrap();
    fs::write(staged.join("sub/new.js"), "new").unwrap();
    let sibling = root.join("parent/sibling.js");
    fs::write(&sibling, "sibling").unwrap();
    let keep = std::env::args().nth(1).unwrap() == "keep";
    let file = sub.join("new.js");
    fs::File::open(staged.join("sub/new.js"))
        .unwrap()
        .set_modified(SystemTime::UNIX_EPOCH + Duration::from_secs(123))
        .unwrap();
    let gate = Arc::new(RwLock::new(()));
    let filter = Arc::clone(&gate);
    let entered = Arc::new(Notify::new());
    let signal = entered.clone();
    let ignored = FsWatcherIgnored::Function(Arc::new(move |path| {
        let signal = signal.clone();
        let lock = Arc::clone(&filter);
        Box::pin(async move {
            if path.ends_with("/ctx") && lock.try_read().is_err() {
                signal.notify_one();
            }
            if path.ends_with("/ctx") || path.ends_with("/sub") {
                let _read = lock.read().await;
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
    watcher
        .watch(
            (once(InternedPath::from(&sibling)), empty()),
            (empty(), empty()),
            (empty(), empty()),
            SystemTime::now(),
            Box::new(rec.clone()),
            Box::new(rec.clone()),
        )
        .await;
    let present = |name: &str| {
        watcher
            .collect_time_info_entries()
            .0
            .iter()
            .any(|(p, entry)| p == sub.join(name).as_str() && !matches!(entry, TimeInfoEntry::Null))
    };
    assert!(!present("old.js"));
    sleep(Duration::from_millis(350)).await;
    rec.drain("initial");
    watcher.pause().unwrap();
    // Hold the native rename events until the subscription update completes.
    let held = gate.write().await;
    fs::rename(&ctx, &old).unwrap();
    fs::rename(&staged, &ctx).unwrap();
    timeout(Duration::from_secs(4), entered.notified())
        .await
        .expect("pending event");
    sleep(Duration::from_millis(100)).await;
    // Subscribe only after the replacement is already complete.
    watcher
        .watch(
            (
                once(InternedPath::from(&file)),
                (!keep).then(|| InternedPath::from(&sibling)).into_iter(),
            ),
            (empty(), empty()),
            (empty(), empty()),
            SystemTime::now(),
            Box::new(rec.clone()),
            Box::new(rec.clone()),
        )
        .await;
    let quiet = Duration::from_millis(350);
    sleep(quiet).await;
    rec.drain("before");
    let snapshot = || {
        println!(
            "file {:?}",
            watcher
                .collect_time_info_entries()
                .0
                .iter()
                .find(|(p, _)| p == file.as_str())
                .unwrap()
                .1
        )
    };
    snapshot();
    drop(held);
    sleep(quiet).await;
    rec.drain("late");
    snapshot();
    fs::write(&file, "edited").unwrap();
    sleep(quiet).await;
    rec.drain("edit");
    let mut remove = vec![InternedPath::from(&file)];
    if keep {
        remove.push(InternedPath::from(&sibling));
    }
    watcher
        .watch(
            (empty(), remove.into_iter()),
            (empty(), empty()),
            (empty(), empty()),
            SystemTime::now(),
            Box::new(rec.clone()),
            Box::new(rec.clone()),
        )
        .await;
    assert_eq!(watcher.index_sizes(), (0, 0));
    watcher.close().await.unwrap();
}
