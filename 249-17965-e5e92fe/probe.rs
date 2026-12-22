use rspack_paths::{AssertUtf8, InternedPath};
use rspack_util::fx_hash::FxHashSet;
use rspack_watcher::{
    EventAggregateHandler, EventHandler, FsWatcher, FsWatcherIgnored, FsWatcherOptions,
};
use std::{
    fs,
    iter::empty,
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
    let file = dir.join("entry.js");
    let marker = root.join("marker.js");
    let past = SystemTime::now() - Duration::from_secs(60);
    for p in [&file, &marker] {
        fs::write(p, "before").unwrap();
        fs::File::open(p).unwrap().set_modified(past).unwrap();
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
            (
                [InternedPath::from(&marker), InternedPath::from(&file)].into_iter(),
                empty(),
            ),
            (empty(), empty()),
            ([InternedPath::from(&file)].into_iter(), empty()),
            SystemTime::now(),
            Box::new(Log),
            Box::new(Log),
        )
        .await;
    println!("ready");
    sleep(Duration::from_millis(400)).await;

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
    println!("withdraw");
    watcher
        .watch(
            (empty(), [InternedPath::from(&file)].into_iter()),
            (empty(), empty()),
            (empty(), empty()),
            SystemTime::now(),
            Box::new(Log),
            Box::new(Log),
        )
        .await;
    snapshot();
    sleep(Duration::from_millis(600)).await;
    snapshot();
    assert_eq!(fs::metadata(&file).unwrap().modified().unwrap(), past);
    println!("edit");
    fs::write(&file, "after").unwrap();
    sleep(Duration::from_millis(400)).await;
    println!("unwatch");
    watcher
        .watch(
            (empty(), empty()),
            (empty(), empty()),
            (empty(), [InternedPath::from(&file)].into_iter()),
            SystemTime::now(),
            Box::new(Log),
            Box::new(Log),
        )
        .await;
    fs::write(&file, "unwatched").unwrap();
    sleep(Duration::from_millis(300)).await;
    println!("marker");
    fs::write(&marker, "control").unwrap();
    sleep(Duration::from_millis(350)).await;
    watcher.close().await.unwrap();
    println!("closed");
}
