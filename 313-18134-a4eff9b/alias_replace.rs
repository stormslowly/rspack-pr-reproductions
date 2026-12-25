use rspack_paths::{AssertUtf8, InternedPath};
use rspack_util::fx_hash::FxHashSet;
use rspack_watcher::{
    EventAggregateHandler, EventHandler, FsWatcher, FsWatcherIgnored, FsWatcherOptions,
};
use std::{
    fs,
    iter::empty,
    os::unix::fs::symlink,
    sync::{Arc, Mutex},
    time::{Duration, SystemTime},
};
use tokio::time::sleep;

#[derive(Clone)]
struct Events(Arc<Mutex<Vec<String>>>, String);

impl Events {
    fn record(&self, kind: &str, path: &str) {
        let name = path.strip_prefix(&self.1).unwrap();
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
    let ctx = root.join("parent/ctx");
    let alias = root.join("alias/ctx");
    fs::create_dir(root.join("parent")).unwrap();
    symlink(root.join("parent"), root.join("alias")).unwrap();
    let mode = std::env::args().nth(1).unwrap();
    let sibling = root.join("alias/sibling.js");
    let staged = root.join("staged");
    fs::write(&sibling, "sibling").unwrap();
    for dir in [&ctx, &staged] {
        fs::create_dir(dir).unwrap();
        fs::File::open(dir)
            .unwrap()
            .set_modified(SystemTime::UNIX_EPOCH + Duration::from_secs(123))
            .unwrap();
    }
    let paths = || std::iter::once(InternedPath::from(&alias));
    let extra = || std::iter::once(InternedPath::from(&sibling));
    let missing = || {
        (mode == "missing")
            .then(|| InternedPath::from(ctx.join("missing.js")))
            .into_iter()
    };
    let watcher = FsWatcher::new(
        FsWatcherOptions {
            follow_symlinks: false,
            aggregate_timeout: Some(50),
            ..Default::default()
        },
        FsWatcherIgnored::None,
    );
    let rec = Events(Default::default(), format!("{root}/"));
    watcher
        .watch(
            (extra(), empty()),
            (paths(), empty()),
            (missing(), empty()),
            SystemTime::now(),
            Box::new(rec.clone()),
            Box::new(rec.clone()),
        )
        .await;
    let snapshot = || {
        let (_, dirs) = watcher.collect_time_info_entries();
        let (_, rspack_watcher::TimeInfoEntry::OnlySafeTimeEntry { safe_time }) = dirs
            .iter()
            .rev()
            .find(|(p, _)| p == alias.as_str())
            .unwrap()
        else {
            panic!("alias/ctx disappeared")
        };
        println!("safe_time {safe_time}");
    };
    let quiet = Duration::from_millis(450);
    sleep(quiet).await;
    rec.take("initial");
    snapshot();
    fs::rename(&ctx, &old).unwrap();
    fs::rename(&staged, &ctx).unwrap();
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
            (empty(), paths()),
            (empty(), missing()),
            SystemTime::now(),
            Box::new(rec.clone()),
            Box::new(rec.clone()),
        )
        .await;
    assert_eq!(watcher.index_sizes(), (0, 0));
    watcher.close().await.unwrap();
}
