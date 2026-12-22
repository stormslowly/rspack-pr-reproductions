use rspack_paths::{AssertUtf8, InternedPath};
use rspack_util::fx_hash::FxHashSet;
use rspack_watcher::{
    EventAggregateHandler, EventHandler, FsWatcher, FsWatcherIgnored, FsWatcherOptions,
};
use std::{
    fs,
    iter::empty,
    sync::{
        Arc,
        atomic::{AtomicBool, Ordering},
    },
    time::{Duration, SystemTime},
};
use tokio::time::sleep;

struct Log;
fn report(kind: &str, path: String) {
    println!("{} {}", kind, path.rsplit('/').next().unwrap());
}
impl EventHandler for Log {
    fn on_change(&self, path: String) -> rspack_error::Result<()> {
        report("raw", path);
        Ok(())
    }
    fn on_delete(&self, path: String) -> rspack_error::Result<()> {
        report("remove", path);
        Ok(())
    }
}
impl EventAggregateHandler for Log {
    fn on_event_handle(&self, changed: FxHashSet<String>, deleted: FxHashSet<String>) {
        for p in changed {
            report("changed", p);
        }
        for p in deleted {
            report("deleted", p);
        }
    }
    fn on_error(&self, e: rspack_error::Error) {
        panic!("{e:?}");
    }
}

#[tokio::main(flavor = "current_thread")]
async fn main() {
    let tmp = tempfile::tempdir().unwrap();
    let root = tmp.path().canonicalize().unwrap().assert_utf8();
    let dir = root.join("src");
    fs::create_dir(&dir).unwrap();
    let mode = std::env::args().nth(1).unwrap();
    let hold = mode == "busy";
    let transient = mode == "between";
    let file = dir.join("theme.js");
    let marker = dir.join("marker.js");
    let sibling = dir.join("other.js");
    let past = SystemTime::now() - Duration::from_secs(60);
    for p in [&marker, &sibling, &file] {
        if transient && p == &file {
            continue;
        }
        fs::write(p, "before").unwrap();
        fs::File::open(p).unwrap().set_modified(past).unwrap();
    }
    let armed = Arc::new(AtomicBool::new(false));
    let entered = Arc::new(tokio::sync::Notify::new());
    let release = Arc::new(tokio::sync::Notify::new());
    let flag = armed.clone();
    let started = entered.clone();
    let resume = release.clone();
    let ignored = FsWatcherIgnored::Function(Arc::new(move |path| {
        let wait = path == sibling.as_str() && flag.swap(false, Ordering::SeqCst);
        let started = started.clone();
        let resume = resume.clone();
        Box::pin(async move {
            if wait {
                started.notify_one();
                resume.notified().await;
            }
            false
        })
    }));
    let watcher = FsWatcher::new(
        FsWatcherOptions {
            poll_interval: Some(200),
            aggregate_timeout: Some(25),
            follow_symlinks: false,
        },
        ignored,
    );
    let add = |path: InternedPath, start| {
        watcher.watch(
            ([path].into_iter(), empty()),
            (empty(), empty()),
            (empty(), empty()),
            start,
            Box::new(Log),
            Box::new(Log),
        )
    };
    add(InternedPath::from(&marker), SystemTime::now()).await;
    sleep(Duration::from_millis(40)).await;
    watcher.pause().unwrap();
    let start = SystemTime::now();
    if transient {
        fs::write(&file, "before").unwrap();
        sleep(Duration::from_millis(65)).await;
    }
    assert_eq!(fs::read_to_string(&file).unwrap(), "before");
    fs::remove_file(&file).unwrap();
    sleep(Duration::from_millis(260)).await;
    let snapshot = || {
        let (files, _) = watcher.collect_time_info_entries();
        println!(
            "snapshot {:?}",
            files
                .into_iter()
                .find(|(p, _)| p == file.as_str())
                .map(|(_, t)| t)
        );
    };
    snapshot();
    if hold {
        armed.store(true, Ordering::SeqCst);
        let held = tokio::time::timeout(Duration::from_millis(350), entered.notified())
            .await
            .is_ok();
        println!("held {held}");
    }
    println!("attach");
    add(InternedPath::from(&file), start).await;
    release.notify_one();
    sleep(Duration::from_millis(750)).await;
    snapshot();
    println!("recreate");
    fs::write(&file, "after").unwrap();
    sleep(Duration::from_millis(450)).await;
    println!("control");
    fs::write(&marker, "after").unwrap();
    sleep(Duration::from_millis(450)).await;
    watcher.close().await.unwrap();
    println!("closed");
}
