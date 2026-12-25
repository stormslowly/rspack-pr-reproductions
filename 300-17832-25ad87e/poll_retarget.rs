use rspack_paths::{AssertUtf8, InternedPath};
use rspack_util::fx_hash::FxHashSet;
use rspack_watcher::{
    EventAggregateHandler, EventHandler, FsWatcher, FsWatcherIgnored, FsWatcherOptions,
};
use std::{
    fs,
    os::unix::fs::symlink,
    sync::{Arc, Mutex},
    time::{Duration, SystemTime},
};
use tokio::time::sleep;

#[derive(Clone, Default)]
struct Log(Arc<Mutex<Vec<String>>>);

impl EventAggregateHandler for Log {
    fn on_event_handle(&self, changed: FxHashSet<String>, deleted: FxHashSet<String>) {
        assert!(deleted.is_empty());
        self.0
            .lock()
            .unwrap()
            .extend(changed.into_iter().map(|p| format!("batch {p}")));
    }
}

impl EventHandler for Log {
    fn on_change(&self, path: String) -> rspack_error::Result<()> {
        self.0.lock().unwrap().push(format!("raw {path}"));
        Ok(())
    }
}

#[tokio::main(flavor = "current_thread")]
async fn main() {
    let tmp = tempfile::tempdir().unwrap();
    let root = tmp.path().canonicalize().unwrap().assert_utf8();
    let ctx = root.join("ctx");
    let before = root.join("before");
    let after = root.join("after");
    for dir in [&ctx, &before, &after] {
        fs::create_dir(dir).unwrap();
    }
    fs::write(after.join("new.js"), "source").unwrap();
    let link = ctx.join("link");
    let file = link.join("new.js");
    let retarget = std::env::args().nth(1).unwrap() == "retarget";
    if retarget {
        symlink(&before, &link).unwrap();
    }
    symlink(&after, root.join("next")).unwrap();

    // Allow every path. Delay only the parent's check of the new physical target.
    let ignored = FsWatcherIgnored::Function(Arc::new(move |path| {
        let delay = path == after.as_str();
        Box::pin(async move {
            if delay {
                sleep(Duration::from_millis(160)).await;
            }
            false
        })
    }));
    let w = FsWatcher::new(
        FsWatcherOptions {
            follow_symlinks: true,
            poll_interval: Some(40),
            aggregate_timeout: Some(30),
        },
        ignored,
    );
    let log = Log::default();
    let empty = || {
        (
            std::iter::empty::<InternedPath>(),
            std::iter::empty::<InternedPath>(),
        )
    };
    w.watch(
        empty(),
        (
            std::iter::once(InternedPath::from(&ctx)),
            std::iter::empty(),
        ),
        empty(),
        SystemTime::now(),
        Box::new(log.clone()),
        Box::new(log.clone()),
    )
    .await;
    sleep(Duration::from_millis(350)).await;
    assert!(
        w.collect_time_info_entries()
            .1
            .iter()
            .any(|e| e.0 == ctx.as_str())
    );
    log.0.lock().unwrap().clear();

    fs::rename(root.join("next"), &link).unwrap();
    sleep(Duration::from_millis(700)).await;
    let snapshot = w
        .collect_time_info_entries()
        .0
        .iter()
        .any(|e| e.0 == file.as_str());
    let events = log.0.lock().unwrap().clone();
    let count = |s: String| events.iter().filter(|e| **e == s).count();
    let raw = count(format!("raw {file}"));
    let batches = count(format!("batch {ctx}"));
    if batches == 2 {
        assert_eq!(
            events,
            vec![
                format!("raw {file}"),
                format!("batch {ctx}"),
                format!("raw {link}"),
                format!("raw {file}"),
                format!("batch {ctx}")
            ]
        );
    }
    println!("raw={raw} batches={batches} snapshot={snapshot}");
    w.close().await.unwrap();
}
