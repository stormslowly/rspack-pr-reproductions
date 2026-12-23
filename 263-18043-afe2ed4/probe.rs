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
        println!(
            "batch changed={} removed={}",
            changed.len(),
            names.join(",")
        );
    }
    fn on_error(&self, error: rspack_error::Error) {
        println!("error {error}");
    }
}

#[tokio::main(flavor = "current_thread")]
async fn main() {
    let tmp = tempfile::tempdir().unwrap();
    let root = tmp.path().canonicalize().unwrap().assert_utf8();
    let file = root.join("theme.js");
    let entry = InternedPath::from(&file);
    let sibling = root.join("gate.js");
    fs::write(&sibling, "gate").unwrap();
    let start = SystemTime::now() - Duration::from_secs(120);
    fs::write(&file, "v1").unwrap();
    fs::File::open(&file)
        .unwrap()
        .set_modified(SystemTime::now() - Duration::from_secs(60))
        .unwrap();
    let entered = Arc::new(Notify::new());
    let release = Arc::new(Notify::new());
    let ignored = {
        let entered = entered.clone();
        let release = release.clone();
        let first = AtomicBool::new(true);
        FsWatcherIgnored::Function(Arc::new(move |path| {
            let gate = path == sibling.as_str() && first.swap(false, Ordering::SeqCst);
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
    let first = watcher.watch(
        (empty(), empty()),
        (empty(), empty()),
        (once(entry.clone()), empty()),
        start,
        Box::new(Log),
        Box::new(Log),
    );
    entered.notified().await;
    let next = SystemTime::now();
    assert_eq!(fs::read_to_string(&file).unwrap(), "v1");
    let overlap = std::env::args().nth(1).unwrap() == "overlap";
    let second = watcher.watch(
        (once(entry.clone()), empty()),
        (empty(), empty()),
        (empty(), (!overlap).then(|| entry.clone()).into_iter()),
        next,
        Box::new(Log),
        Box::new(Log),
    );
    let marker = root.join("third-batch-missing.js");
    let third = watcher.watch(
        (empty(), empty()),
        (empty(), empty()),
        (
            once(InternedPath::from(&marker)),
            overlap.then(|| entry.clone()).into_iter(),
        ),
        SystemTime::now(),
        Box::new(Log),
        Box::new(Log),
    );
    loop {
        let (times, _) = watcher.collect_time_info_entries();
        if times
            .iter()
            .any(|(p, t)| p == file.as_str() && matches!(t, TimeInfoEntry::Entry { .. }))
            && times
                .iter()
                .any(|(p, t)| p == marker.as_str() && *t == TimeInfoEntry::Null)
            && watcher.index_sizes().1 == 2
        {
            break;
        }
        tokio::time::sleep(Duration::from_millis(1)).await;
    }
    println!("finish scan");
    release.notify_one();
    first.await;
    second.await;
    third.await;
    tokio::time::sleep(Duration::from_millis(300)).await;
    let (times, _) = watcher.collect_time_info_entries();
    assert!(
        times
            .iter()
            .any(|(p, t)| p == file.as_str() && matches!(t, TimeInfoEntry::Entry { .. }))
    );
    println!("edit");
    fs::write(&file, "v2").unwrap();
    tokio::time::sleep(Duration::from_millis(300)).await;
    watcher
        .watch(
            (empty(), once(entry)),
            (empty(), empty()),
            (empty(), once(InternedPath::from(&marker))),
            SystemTime::now(),
            Box::new(Log),
            Box::new(Log),
        )
        .await;
    assert_eq!(watcher.index_sizes(), (0, 0));
    watcher.close().await.unwrap();
    println!("closed");
}
