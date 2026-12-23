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
    let dir = tmp.path().canonicalize().unwrap().assert_utf8();
    let marker = dir.join("marker.js");
    let file = dir.join("theme.js");
    fs::write(&marker, "marker").unwrap();
    fs::File::open(&marker).unwrap()
        .set_modified(SystemTime::now() - Duration::from_secs(60)).unwrap();
    let args: Vec<_> = std::env::args().collect();
    let fast = args[1] == "fast";
    let poll = args[2] == "poll";
    let watcher = FsWatcher::new(
        FsWatcherOptions {
            poll_interval: poll.then_some(600),
            aggregate_timeout: Some(25),
            follow_symlinks: false,
        },
        FsWatcherIgnored::None,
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
    let ready = std::time::Instant::now();
    sleep(Duration::from_millis(50)).await;
    watcher.pause().unwrap();
    let start = SystemTime::now();
    fs::write(&file, "v1").unwrap();
    sleep(Duration::from_millis(80)).await;
    assert_eq!(fs::read_to_string(&file).unwrap(), "v1");
    fs::remove_file(&file).unwrap();
    sleep(Duration::from_millis(if fast { 80 } else { 700 })).await;
    println!("register");
    add(InternedPath::from(&file), start).await;
    if fast {
        assert!(ready.elapsed() < Duration::from_millis(500));
    }
    sleep(Duration::from_millis(1450)).await;
    let (files, _) = watcher.collect_time_info_entries();
    println!("snapshot {:?}", files.into_iter().find(|(p, _)| p == file.as_str()).map(|(_, e)| e));
    println!("recreate");
    fs::write(&file, "v2").unwrap();
    sleep(Duration::from_millis(800)).await;
    println!("delete");
    fs::remove_file(&file).unwrap();
    sleep(Duration::from_millis(800)).await;
    watcher.close().await.unwrap();
    println!("closed");
}
