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
    let marker = root.join("marker.js");
    let file = root.join("theme.js");
    let theme = InternedPath::from(&file);
    let promote = std::env::args().nth(1).unwrap() == "promote";
    fs::write(&marker, "before").unwrap();
    fs::File::open(&marker)
        .unwrap()
        .set_modified(SystemTime::now() - Duration::from_secs(60))
        .unwrap();
    let watcher = FsWatcher::new(
        FsWatcherOptions {
            poll_interval: Some(500),
            aggregate_timeout: Some(40),
            follow_symlinks: false,
        },
        FsWatcherIgnored::None,
    );
    watcher
        .watch(
            ([InternedPath::from(&marker)].into_iter(), empty()),
            (empty(), empty()),
            ([theme.clone()].into_iter(), empty()),
            SystemTime::now(),
            Box::new(Log),
            Box::new(Log),
        )
        .await;
    sleep(Duration::from_millis(60)).await;
    watcher.pause().unwrap();
    let start = SystemTime::now();
    sleep(Duration::from_millis(570)).await;
    fs::write(&file, "generated").unwrap();
    assert_eq!(fs::read_to_string(&file).unwrap(), "generated");
    sleep(Duration::from_millis(65)).await;
    println!("register");
    watcher
        .watch(
            (promote.then(|| theme.clone()).into_iter(), empty()),
            (empty(), empty()),
            (empty(), promote.then(|| theme.clone()).into_iter()),
            start,
            Box::new(Log),
            Box::new(Log),
        )
        .await;
    sleep(Duration::from_millis(140)).await;
    assert!(file.is_file());
    println!("present");
    sleep(Duration::from_millis(680)).await;
    let (times, _) = watcher.collect_time_info_entries();
    println!(
        "snapshot {:?}",
        times
            .into_iter()
            .find(|(p, _)| p == file.as_str())
            .map(|(_, e)| e)
    );
    println!("edit");
    fs::write(&file, "edited").unwrap();
    sleep(Duration::from_millis(720)).await;
    println!("delete");
    fs::remove_file(&file).unwrap();
    sleep(Duration::from_millis(720)).await;
    watcher.close().await.unwrap();
    println!("closed");
}
