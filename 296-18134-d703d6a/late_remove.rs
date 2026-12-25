use rspack_paths::{AssertUtf8, InternedPath};
use rspack_util::fx_hash::FxHashSet;
use rspack_watcher::{
    EventAggregateHandler, EventHandler, FsWatcher, FsWatcherIgnored, FsWatcherOptions,
    TimeInfoEntry,
};
use std::{
    fs,
    iter::{empty, once},
    os::unix::fs::symlink,
    sync::{
        Arc, Mutex,
        atomic::{AtomicUsize, Ordering},
    },
    time::{Duration, SystemTime},
};
use tokio::{
    sync::{Notify, RwLock},
    time::{sleep, timeout},
};

#[derive(Clone, Default)]
struct Events(Arc<Mutex<Vec<String>>>);

impl Events {
    fn record(&self, kind: &str, path: &str) {
        let name = path.rsplit('/').next().unwrap();
        self.0.lock().unwrap().push(format!("{kind}:{name}"));
    }

    fn take(&self, label: &str) {
        println!("{label} {:?}", std::mem::take(&mut *self.0.lock().unwrap()));
    }
}

impl EventHandler for Events {
    fn on_change(&self, path: String) -> rspack_error::Result<()> {
        self.record("change", &path);
        Ok(())
    }
    fn on_delete(&self, path: String) -> rspack_error::Result<()> {
        self.record("remove", &path);
        Ok(())
    }
    fn on_context_remove(&self, path: String) -> rspack_error::Result<()> {
        self.record("context-remove", &path);
        Ok(())
    }
}

impl EventAggregateHandler for Events {
    fn on_event_handle(&self, changed: FxHashSet<String>, deleted: FxHashSet<String>) {
        for path in changed {
            self.record("changed", &path);
        }
        for path in deleted {
            self.record("deleted", &path);
        }
    }
    fn on_error(&self, error: rspack_error::Error) {
        eprintln!("{error}");
        std::process::exit(1);
    }
}

#[tokio::main(flavor = "current_thread")]
async fn main() {
    let tmp = tempfile::tempdir().unwrap();
    let root = tmp.path().canonicalize().unwrap().assert_utf8();
    let old = root.join("old");
    let staged = root.join("staged");
    let ctx = root.join("parent/ctx");
    fs::create_dir_all(ctx.parent().unwrap()).unwrap();
    fs::create_dir(&old).unwrap();
    fs::create_dir(&staged).unwrap();
    fs::create_dir(staged.join("sub")).unwrap();
    fs::write(staged.join("sub/input.js"), "initial").unwrap();
    for dir in [&old, &staged] {
        fs::File::open(dir)
            .unwrap()
            .set_modified(SystemTime::UNIX_EPOCH + Duration::from_secs(123))
            .unwrap();
    }
    symlink(&old, &ctx).unwrap();

    let rearm = std::env::args().nth(1).unwrap() == "rearm";
    let gate = Arc::new(RwLock::new(()));
    let filter = Arc::clone(&gate);
    let delayed = Arc::new(Notify::new());
    let entered = Arc::clone(&delayed);
    let resume = Arc::new(Notify::new());
    let release = Arc::clone(&resume);
    // Only count calls from the swap, never those from initial registration.
    let armed = Arc::new(AtomicUsize::new(2));
    let order = Arc::clone(&armed);
    let watcher = FsWatcher::new(
        FsWatcherOptions {
            follow_symlinks: false,
            aggregate_timeout: Some(50),
            ..Default::default()
        },
        FsWatcherIgnored::Function(Arc::new(move |path| {
            let wait = path.ends_with("/ctx") && order.fetch_add(1, Ordering::SeqCst) == 1;
            let entered = Arc::clone(&entered);
            let release = Arc::clone(&release);
            let lock = Arc::clone(&filter);
            Box::pin(async move {
                let _read = lock.read().await;
                if wait {
                    entered.notify_one();
                    release.notified().await;
                }
                false
            })
        })),
    );
    let rec = Events::default();
    watcher
        .watch(
            (empty(), empty()),
            (once(InternedPath::from(&ctx)), empty()),
            (empty(), empty()),
            SystemTime::now(),
            Box::new(rec.clone()),
            Box::new(rec.clone()),
        )
        .await;
    let snapshot = || {
        let (files, dirs) = watcher.collect_time_info_entries();
        let (.., TimeInfoEntry::OnlySafeTimeEntry { safe_time }) =
            dirs.iter().rev().find(|(p, _)| p == ctx.as_str()).unwrap()
        else {
            panic!("missing context");
        };
        assert!(
            files
                .iter()
                .any(|(p, e)| p == ctx.join("sub/input.js").as_str()
                    && matches!(e, TimeInfoEntry::Entry { .. }))
        );
        println!("safe_time {safe_time}");
    };
    let quiet = Duration::from_millis(350);
    sleep(quiet).await;
    rec.take("initial");
    // Allow the parent stat to recover the new tree before DirSelfRemoved runs.
    let held = gate.write().await;
    armed.store(0, Ordering::SeqCst);
    fs::remove_file(&ctx).unwrap();
    fs::rename(&staged, &ctx).unwrap();
    sleep(Duration::from_millis(100)).await;
    drop(held);
    timeout(Duration::from_secs(3), delayed.notified())
        .await
        .expect("second ctx callback");
    sleep(quiet).await;
    rec.take("swap");
    snapshot();
    if rearm {
        watcher.pause().unwrap();
        let (changed, deleted) = watcher.take_aggregated();
        assert!(changed.is_empty() && deleted.is_empty());
        watcher
            .watch(
                (empty(), empty()),
                (empty(), empty()),
                (empty(), empty()),
                SystemTime::now(),
                Box::new(rec.clone()),
                Box::new(rec.clone()),
            )
            .await;
    }
    sleep(quiet).await;
    rec.take("before_release");
    resume.notify_one();
    sleep(quiet).await;
    rec.take("late");
    snapshot();
    fs::write(ctx.join("sub/input.js"), "new").unwrap();
    sleep(quiet).await;
    rec.take("new");
    fs::write(old.join("former.js"), "old").unwrap();
    sleep(quiet).await;
    rec.take("former");
    watcher
        .watch(
            (empty(), empty()),
            (empty(), once(InternedPath::from(&ctx))),
            (empty(), empty()),
            SystemTime::now(),
            Box::new(rec.clone()),
            Box::new(rec.clone()),
        )
        .await;
    assert_eq!(watcher.index_sizes(), (0, 0));
    watcher.close().await.unwrap();
}
