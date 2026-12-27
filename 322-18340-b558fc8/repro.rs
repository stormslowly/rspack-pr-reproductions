use rspack_paths::{AssertUtf8, InternedPath};
use rspack_util::fx_hash::FxHashSet;
use rspack_watcher::{
    EventAggregateHandler, EventHandler, FsWatcher, FsWatcherIgnored, FsWatcherOptions,
    TimeInfoEntry,
};
use std::{
    fs,
    iter::{empty, once},
    os::unix::fs::PermissionsExt,
    sync::{
        Arc, Mutex,
        atomic::{AtomicBool, Ordering},
    },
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
    fs::create_dir_all(&ctx).unwrap();
    let file = ctx.join("file.js");
    fs::write(&file, "export default 1;").unwrap();
    let orig_perms = fs::metadata(&ctx).unwrap().permissions();
    fs::set_permissions(&ctx, fs::Permissions::from_mode(0o111)).unwrap();
    assert!(fs::read_dir(&ctx).is_err(), "must not run as root");

    let armed = Arc::new(AtomicBool::new(false));
    let entered = Arc::new(Notify::new());
    let release = Arc::new(Notify::new());
    let delay = std::env::args().nth(1).unwrap() == "delay";
    let ignored = FsWatcherIgnored::Function(Arc::new({
        let armed = Arc::clone(&armed);
        let entered = Arc::clone(&entered);
        let release = Arc::clone(&release);
        move |path| {
            let block = path.ends_with("/file.js") && armed.swap(false, Ordering::SeqCst);
            let entered = Arc::clone(&entered);
            let release = Arc::clone(&release);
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
            follow_symlinks: false,
            aggregate_timeout: Some(50),
            ..Default::default()
        },
        ignored,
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

    if delay {
        armed.store(true, Ordering::SeqCst);
    }
    fs::set_permissions(&ctx, orig_perms).unwrap();
    if delay {
        timeout(Duration::from_secs(3), entered.notified())
            .await
            .expect("recovery scan file check");
    } else {
        sleep(Duration::from_millis(150)).await;
    }
    fs::remove_dir_all(&ctx).unwrap();
    sleep(Duration::from_millis(250)).await;
    if delay {
        release.notify_one();
    }
    sleep(Duration::from_millis(300)).await;
    rec.drain("after_remove");

    fs::create_dir(&ctx).unwrap();
    let new_file = ctx.join("new.js");
    fs::write(&new_file, "v1").unwrap();
    sleep(Duration::from_millis(350)).await;
    rec.drain("recreate");

    let has_new = watcher
        .collect_time_info_entries()
        .0
        .iter()
        .any(|(p, e)| p == new_file.as_str() && !matches!(e, TimeInfoEntry::Null));
    println!("has_new {has_new}");

    fs::write(&new_file, "v2").unwrap();
    sleep(Duration::from_millis(350)).await;
    rec.drain("edit");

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
