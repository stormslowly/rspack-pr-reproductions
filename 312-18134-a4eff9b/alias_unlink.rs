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
    fs::create_dir(&old).unwrap();
    symlink(&old, &ctx).unwrap();
    let paths = || {
        [InternedPath::from(&alias)]
            .into_iter()
            .chain((mode == "both").then(|| InternedPath::from(&ctx)))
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
            (empty(), empty()),
            (paths(), empty()),
            (empty(), empty()),
            SystemTime::now(),
            Box::new(rec.clone()),
            Box::new(rec.clone()),
        )
        .await;
    let snapshot = || {
        let (_, dirs) = watcher.collect_time_info_entries();
        for path in [&ctx, &alias] {
            println!(
                "{} {:?}",
                path.strip_prefix(&root).unwrap(),
                dirs.iter()
                    .rev()
                    .find(|(p, _)| p == path.as_str())
                    .map(|(_, t)| t)
            );
        }
    };
    let quiet = Duration::from_millis(350);
    sleep(quiet).await;
    rec.take("initial");
    snapshot();
    fs::remove_file(&ctx).unwrap();
    sleep(quiet).await;
    rec.take("unlink");
    snapshot();
    fs::write(old.join("former.js"), "old").unwrap();
    sleep(quiet).await;
    rec.take("former");
    snapshot();
    fs::create_dir(&ctx).unwrap();
    sleep(quiet).await;
    rec.take("restore");
    snapshot();
    fs::write(ctx.join("new.js"), "new").unwrap();
    sleep(quiet).await;
    rec.take("new");
    watcher
        .watch(
            (empty(), empty()),
            (empty(), paths()),
            (empty(), empty()),
            SystemTime::now(),
            Box::new(rec.clone()),
            Box::new(rec.clone()),
        )
        .await;
    assert_eq!(watcher.index_sizes(), (0, 0));
    watcher.close().await.unwrap();
}
