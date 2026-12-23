use rspack_paths::{AssertUtf8, InternedPath};
use rspack_util::fx_hash::FxHashSet;
use rspack_watcher::{
    EventAggregateHandler, EventHandler, FsWatcher, FsWatcherIgnored, FsWatcherOptions,
    TimeInfoEntry,
};
use std::{
    fs,
    iter::{empty, once},
    sync::{
        Arc,
        atomic::{AtomicBool, Ordering},
    },
    time::{Duration, SystemTime},
};
use tokio::sync::Notify;

struct Log;

fn name(path: &str) -> &str {
    path.rsplit('/').next().unwrap()
}

impl EventHandler for Log {
    fn on_delete(&self, path: String) -> rspack_error::Result<()> {
        println!("remove {}", name(&path));
        Ok(())
    }
    fn on_change(&self, path: String) -> rspack_error::Result<()> {
        println!("change {}", name(&path));
        Ok(())
    }
}

impl EventAggregateHandler for Log {
    fn on_event_handle(&self, changed: FxHashSet<String>, deleted: FxHashSet<String>) {
        let mut names: Vec<_> = deleted.iter().map(|p| name(p)).collect();
        names.sort();
        println!("batch changed={changed:?} removed={}", names.join(","));
    }
    fn on_error(&self, error: rspack_error::Error) {
        println!("error {error}");
    }
}

#[tokio::main(flavor = "current_thread")]
async fn main() {
    let tmp = tempfile::tempdir().unwrap();
    let root = tmp.path().canonicalize().unwrap().assert_utf8();
    let promoted = root.join("promoted.js");
    let fresh = root.join("fresh.js");
    let mut files = vec![InternedPath::from(&promoted)];
    if std::env::args().nth(1).unwrap() == "pair" {
        files.push(InternedPath::from(&fresh));
    }
    let entered = Arc::new(Notify::new());
    let release = Arc::new(Notify::new());
    let ignored = {
        let entered = entered.clone();
        let release = release.clone();
        let first = AtomicBool::new(true);
        FsWatcherIgnored::Function(Arc::new(move |_| {
            let gate = first.swap(false, Ordering::SeqCst);
            let entered = entered.clone();
            let release = release.clone();
            Box::pin(async move {
                if gate {
                    entered.notify_one();
                    release.notified().await;
                }
                false
            })
        }))
    };
    let watcher = FsWatcher::new(
        FsWatcherOptions {
            aggregate_timeout: Some(20),
            ..Default::default()
        },
        ignored,
    );
    assert!(!promoted.exists());
    let first = watcher.watch(
        (empty(), empty()),
        (empty(), empty()),
        (once(files[0].clone()), empty()),
        SystemTime::now(),
        Box::new(Log),
        Box::new(Log),
    );
    entered.notified().await;
    watcher.pause().unwrap();
    let start = SystemTime::now();
    for path in files.iter().map(|p| p.as_path()) {
        fs::write(path, "generated").unwrap();
        assert_eq!(fs::read_to_string(path).unwrap(), "generated");
        fs::remove_file(path).unwrap();
    }
    release.notify_one();
    first.await;
    println!("register");
    watcher
        .watch(
            (files.clone().into_iter(), empty()),
            (empty(), empty()),
            (empty(), once(files[0].clone())),
            start,
            Box::new(Log),
            Box::new(Log),
        )
        .await;
    tokio::time::sleep(Duration::from_millis(400)).await;
    let (times, _) = watcher.collect_time_info_entries();
    for path in &files {
        assert!(
            times
                .iter()
                .any(|(p, t)| p == path.as_str() && *t == TimeInfoEntry::Null)
        );
    }
    assert_eq!(watcher.peek_aggregated(), Default::default());
    println!("snapshot null");
    watcher
        .watch(
            (empty(), files.into_iter()),
            (empty(), empty()),
            (empty(), empty()),
            SystemTime::now(),
            Box::new(Log),
            Box::new(Log),
        )
        .await;
    assert_eq!(watcher.index_sizes(), (0, 0));
    watcher.close().await.unwrap();
    println!("closed");
}
