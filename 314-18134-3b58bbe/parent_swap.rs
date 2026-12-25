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
    let tmp = tempfile::tempdir().unwrap();
    let root = tmp.path().canonicalize().unwrap().assert_utf8();
    let old = root.join("old");
    let staged = root.join("stage");
    let ctx = root.join("parent/ctx");
    let linked = std::env::args().nth(2).unwrap() == "link";
    fs::create_dir(root.join("parent")).unwrap();
    if linked {
        fs::create_dir(&old).unwrap();
        std::os::unix::fs::symlink(&old, &ctx).unwrap();
    } else {
        fs::create_dir(&ctx).unwrap();
    }
    fs::create_dir(&staged).unwrap();
    fs::write(ctx.join("old.js"), "old").unwrap();
    fs::write(staged.join("new.js"), "new").unwrap();
    let watched = InternedPath::from(if linked {
        ctx.clone()
    } else {
        root.join("parent")
    });
    let delay = std::env::args().nth(1).unwrap() == "delay";
    let gate = Arc::new(RwLock::new(()));
    let filter = Arc::clone(&gate);
    let entered = Arc::new(Notify::new());
    let signal = entered.clone();
    let ignored = FsWatcherIgnored::Function(Arc::new(move |path| {
        let signal = signal.clone();
        let lock = Arc::clone(&filter);
        Box::pin(async move {
            if linked || path.ends_with("/ctx") {
                if lock.try_read().is_err() {
                    signal.notify_one();
                }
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
            (empty(), empty()),
            (once(watched.clone()), empty()),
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
            .any(|(p, entry)| p == ctx.join(name).as_str() && !matches!(entry, TimeInfoEntry::Null))
    };
    assert!(present("old.js"));
    sleep(Duration::from_millis(350)).await;
    rec.drain("initial");

    // Keep the predicate pending across the swap. It never excludes an entry.
    let held = gate.write().await;
    if linked {
        fs::remove_file(&ctx).unwrap();
    } else {
        fs::rename(&ctx, &old).unwrap();
    }
    fs::rename(&staged, &ctx).unwrap();
    assert!(ctx.join("new.js").is_file());
    if delay {
        timeout(Duration::from_secs(4), entered.notified())
            .await
            .expect("pending ignored check");
        sleep(Duration::from_millis(300)).await;
    }
    rec.drain("early");
    println!(
        "early_snapshot old={} new={}",
        present("old.js"),
        present("new.js")
    );
    drop(held);
    let quiet = Duration::from_millis(450);
    sleep(quiet).await;
    rec.drain("replace");
    println!("old={} new={}", present("old.js"), present("new.js"));
    for (step, path) in [("edit", ctx.join("new.js")), ("former", old.join("old.js"))] {
        fs::write(path, "edited").unwrap();
        sleep(quiet).await;
        rec.drain(step);
    }
    watcher
        .watch(
            (empty(), empty()),
            (empty(), once(watched)),
            (empty(), empty()),
            SystemTime::now(),
            Box::new(rec.clone()),
            Box::new(rec.clone()),
        )
        .await;
    assert_eq!(watcher.index_sizes(), (0, 0));
    watcher.close().await.unwrap();
}
