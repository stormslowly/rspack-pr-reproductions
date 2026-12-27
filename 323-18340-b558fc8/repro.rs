use rspack_paths::{AssertUtf8, InternedPath};
use rspack_util::fx_hash::FxHashSet;
use rspack_watcher::{
    EventAggregateHandler, EventHandler, FsWatcher, FsWatcherIgnored, FsWatcherOptions,
};
use std::{
    fs,
    iter::{empty, once},
    os::unix::fs::PermissionsExt,
    sync::{Arc, Mutex},
    time::{Duration, SystemTime},
};
use tokio::time::sleep;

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
        let msg = err.to_string();
        if !msg.contains("Permission denied") {
            eprintln!("unexpected watcher error: {err}");
            std::process::exit(1);
        }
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
    let temp = tempfile::tempdir().unwrap();
    let root = temp.path().canonicalize().unwrap().assert_utf8();
    let parent = root.join("parent");
    let ctx = parent.join("ctx");
    let stage = root.join("stage");
    fs::create_dir_all(&ctx).unwrap();
    fs::create_dir(&stage).unwrap();
    let unreadable = std::env::args().nth(1).unwrap() == "unreadable";
    if unreadable {
        fs::set_permissions(&stage, fs::Permissions::from_mode(0o311)).unwrap();
        assert!(fs::read_dir(&stage).is_err(), "must not run as root");
    }

    let watcher = FsWatcher::new(
        FsWatcherOptions {
            follow_symlinks: false,
            aggregate_timeout: Some(50),
            ..Default::default()
        },
        FsWatcherIgnored::None,
    );
    let watched = InternedPath::from(ctx.clone());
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
    sleep(Duration::from_millis(250)).await;
    rec.drain("initial");

    fs::remove_dir(&ctx).unwrap();
    sleep(Duration::from_millis(300)).await;
    rec.drain("remove");

    fs::rename(&stage, &ctx).unwrap();
    sleep(Duration::from_millis(400)).await;
    rec.drain("recreate");

    let _ = fs::set_permissions(&ctx, fs::Permissions::from_mode(0o755));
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
