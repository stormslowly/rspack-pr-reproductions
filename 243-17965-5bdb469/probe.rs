use rspack_paths::{AssertUtf8, InternedPath};
use rspack_util::fx_hash::FxHashSet;
use rspack_watcher::{
    EventAggregateHandler, EventHandler, FsWatcher, FsWatcherIgnored, FsWatcherOptions,
};
use std::{
    fs,
    iter::{empty, once},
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
    let mode = std::env::args().nth(1).unwrap();
    let tmp = tempfile::tempdir().unwrap();
    let root = tmp.path().canonicalize().unwrap().assert_utf8();
    let dir = root.join("src");
    fs::create_dir(&dir).unwrap();
    let marker = root.join("marker.js");
    let past = SystemTime::now() - Duration::from_secs(60);
    fs::write(&marker, "before").unwrap();
    fs::File::open(&marker).unwrap().set_modified(past).unwrap();
    let stamp = if mode == "future" {
        SystemTime::now() + Duration::from_secs(60)
    } else {
        past
    };
    fs::File::open(&dir).unwrap().set_modified(stamp).unwrap();
    let original = fs::metadata(&dir).unwrap().modified().unwrap();
    if mode == "idle" {
        sleep(Duration::from_millis(2200)).await;
    }
    let watcher = FsWatcher::new(
        FsWatcherOptions {
            poll_interval: Some(50),
            aggregate_timeout: Some(20),
            follow_symlinks: false,
        },
        FsWatcherIgnored::None,
    );

    watcher
        .watch(
            (once(InternedPath::from(&marker)), empty()),
            (empty(), empty()),
            (once(InternedPath::from(&dir)), empty()),
            SystemTime::now(),
            Box::new(Log),
            Box::new(Log),
        )
        .await;
    println!("ready");
    sleep(Duration::from_millis(400)).await;
    println!("marker");
    fs::write(&marker, "after").unwrap();
    sleep(Duration::from_millis(350)).await;
    assert_eq!(fs::metadata(&dir).unwrap().modified().unwrap(), original);
    watcher.close().await.unwrap();
    println!("closed");
}
