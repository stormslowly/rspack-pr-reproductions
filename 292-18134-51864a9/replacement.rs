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
    let target = root.join("old");
    let staged = root.join("stage");
    let ctx = root.join("parent/ctx");
    fs::create_dir_all(target.join("sub")).unwrap();
    fs::create_dir_all(staged.join("sub")).unwrap();
    fs::create_dir_all(ctx.parent().unwrap()).unwrap();
    fs::write(target.join("sub/old.js"), "old").unwrap();
    fs::write(staged.join("sub/new.js"), "new").unwrap();
    symlink(&target, &ctx).unwrap();
    let sibling = root.join("parent/sibling.js");
    fs::write(&sibling, "sibling").unwrap();
    let keep_parent = std::env::args().nth(1).unwrap() == "sibling";
    let gate = Arc::new(RwLock::new(()));
    let filter = Arc::clone(&gate);
    let ignored = FsWatcherIgnored::Function(Arc::new(move |_| {
        let lock = Arc::clone(&filter);
        Box::pin(async move {
            let _read = lock.read().await;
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
            (
                keep_parent
                    .then(|| InternedPath::from(&sibling))
                    .into_iter(),
                empty(),
            ),
            (once(InternedPath::from(&ctx)), empty()),
            (empty(), empty()),
            SystemTime::now() + Duration::from_secs(60),
            Box::new(rec.clone()),
            Box::new(rec.clone()),
        )
        .await;
    let present = |name: &str| {
        watcher
            .collect_time_info_entries()
            .0
            .iter()
            .any(|(p, entry)| p == ctx.join(name).as_str() && !matches!(entry, TimeInfoEntry::Null))
    };
    assert!(present("sub/old.js"));
    // Let both native removal handlers observe the completed replacement.
    let held = gate.write().await;
    fs::remove_file(&ctx).unwrap();
    fs::rename(&staged, &ctx).unwrap();
    sleep(Duration::from_millis(100)).await;
    drop(held);
    let quiet = Duration::from_millis(450);
    sleep(quiet).await;
    rec.drain("replace");
    println!(
        "old={} new={}",
        present("sub/old.js"),
        present("sub/new.js")
    );
    for (step, path) in [
        ("edit", ctx.join("sub/new.js")),
        ("control", ctx.join("control.js")),
        ("former", target.join("sub/old.js")),
    ] {
        fs::write(path, "edited").unwrap();
        sleep(quiet).await;
        rec.drain(step);
    }
    watcher
        .watch(
            (
                empty(),
                keep_parent
                    .then(|| InternedPath::from(&sibling))
                    .into_iter(),
            ),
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
