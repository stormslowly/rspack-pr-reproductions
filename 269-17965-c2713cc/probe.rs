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
    use std::os::unix::fs::symlink;
    let tmp = tempfile::tempdir().unwrap();
    let root = tmp.path().canonicalize().unwrap().assert_utf8();
    let src = root.join("src");
    fs::create_dir(&src).unwrap();
    let link = src.join("theme.js");
    let a = root.join("a.js");
    let b = root.join("b.js");
    let past = SystemTime::UNIX_EPOCH + Duration::from_secs(1_600_000_000);
    for (path, text) in [(&a, "one"), (&b, "two")] {
        fs::write(path, text).unwrap();
        fs::File::open(path).unwrap().set_modified(past).unwrap();
    }
    symlink(&a, &link).unwrap();
    sleep(Duration::from_millis(2200)).await;
    let args: Vec<_> = std::env::args().collect();
    let poll = args[1] == "poll";
    let watcher = FsWatcher::new(
        FsWatcherOptions {
            poll_interval: poll.then_some(600),
            aggregate_timeout: Some(25),
            follow_symlinks: false,
        },
        FsWatcherIgnored::None,
    );
    watcher
        .watch(
            ([InternedPath::from(&link)].into_iter(), empty()),
            (empty(), empty()),
            (empty(), empty()),
            SystemTime::now(),
            Box::new(Log),
            Box::new(Log),
        )
        .await;
    let ready = std::time::Instant::now();
    let snap = || {
        let (files, _) = watcher.collect_time_info_entries();
        println!(
            "snapshot {:?}",
            files
                .into_iter()
                .find(|(p, _)| p == link.as_str())
                .map(|(_, e)| e)
        );
    };
    assert_eq!(fs::read_to_string(&link).unwrap(), "one");
    snap();
    sleep(Duration::from_millis(100)).await;
    println!("start");
    match args[2].as_str() {
        "edit" => fs::write(&a, "two").unwrap(),
        "atomic" => {
            let next = root.join("next");
            symlink(&b, &next).unwrap();
            fs::rename(next, &link).unwrap();
        }
        "swap" => {
            fs::remove_file(&link).unwrap();
            sleep(Duration::from_millis(100)).await;
            symlink(&b, &link).unwrap();
        }
        _ => panic!(),
    }
    assert!(ready.elapsed() < Duration::from_millis(500));
    assert_eq!(fs::read_to_string(&link).unwrap(), "two");
    sleep(Duration::from_millis(1400)).await;
    snap();
    println!("delete");
    fs::remove_file(&link).unwrap();
    sleep(Duration::from_millis(810)).await;
    watcher.close().await.unwrap();
    println!("closed");
}
