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
    sync::{Arc, Mutex},
    time::{Duration, SystemTime},
};
use tokio::{sync::RwLock, time::sleep};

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
    let sibling = root.join("parent/sibling.js");
    fs::create_dir_all(ctx.parent().unwrap()).unwrap();
    fs::write(&sibling, "sibling").unwrap();
    fs::create_dir(&old).unwrap();
    fs::create_dir(&staged).unwrap();
    for dir in [&old, &staged] {
        fs::File::open(dir)
            .unwrap()
            .set_modified(SystemTime::UNIX_EPOCH + Duration::from_secs(123))
            .unwrap();
    }
    symlink(&old, &ctx).unwrap();

    let keep_parent = std::env::args().nth(1).unwrap() == "sibling";
    let extra = || {
        keep_parent
            .then(|| InternedPath::from(&sibling))
            .into_iter()
    };
    let gate = Arc::new(RwLock::new(()));
    let filter = Arc::clone(&gate);
    let watcher = FsWatcher::new(
        FsWatcherOptions {
            follow_symlinks: false,
            aggregate_timeout: Some(50),
            ..Default::default()
        },
        FsWatcherIgnored::Function(Arc::new(move |_| {
            let lock = Arc::clone(&filter);
            Box::pin(async move {
                let _read = lock.read().await;
                false
            })
        })),
    );
    let rec = Events::default();
    watcher
        .watch(
            (extra(), empty()),
            (once(InternedPath::from(&ctx)), empty()),
            (empty(), empty()),
            SystemTime::now(),
            Box::new(rec.clone()),
            Box::new(rec.clone()),
        )
        .await;
    let snapshot = || {
        let (_, dirs) = watcher.collect_time_info_entries();
        let dir = dirs.iter().rev().find(|(p, _)| p == ctx.as_str()).unwrap();
        let TimeInfoEntry::OnlySafeTimeEntry { safe_time } = dir.1 else {
            panic!("missing context: {dir:?}");
        };
        println!("safe_time {safe_time}");
    };
    let quiet = Duration::from_millis(500);
    sleep(quiet).await;
    rec.take("initial");
    snapshot();
    // Both removal handlers see the completed swap, as in the PR's regression test.
    let held = gate.write().await;
    fs::remove_file(&ctx).unwrap();
    fs::rename(&staged, &ctx).unwrap();
    sleep(Duration::from_millis(100)).await;
    drop(held);
    sleep(quiet).await;
    rec.take("swap");
    snapshot();
    fs::write(ctx.join("new.js"), "new").unwrap();
    sleep(quiet).await;
    rec.take("new");
    fs::write(old.join("former.js"), "old").unwrap();
    sleep(quiet).await;
    rec.take("former");
    watcher
        .watch(
            (empty(), extra()),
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
