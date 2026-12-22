use rspack_paths::{AssertUtf8, InternedPath};
use rspack_util::fx_hash::FxHashSet;
use rspack_watcher::{
    EventAggregateHandler, EventHandler, FsWatcher, FsWatcherIgnored, FsWatcherOptions,
};
use std::{
    fs,
    iter::empty,
    os::unix::fs::PermissionsExt,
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
            (empty(), empty()),
            SystemTime::now(),
            Box::new(Log),
            Box::new(Log),
        )
        .await;
    println!("ready");
    sleep(Duration::from_millis(400)).await;

    println!("deny");
    fs::set_permissions(&dir, fs::Permissions::from_mode(0o111)).unwrap();
    assert_eq!(
        fs::read_dir(&dir).unwrap_err().kind(),
        std::io::ErrorKind::PermissionDenied
    );
    sleep(Duration::from_millis(500)).await;
    println!("restore");
    fs::set_permissions(&dir, fs::Permissions::from_mode(0o700)).unwrap();
    fs::read_dir(&dir).unwrap();
    sleep(Duration::from_millis(500)).await;
    println!("edit");
    fs::write(&file, "after").unwrap();
    sleep(Duration::from_millis(1000)).await;
    println!("marker");
    fs::write(&marker, "after").unwrap();
    sleep(Duration::from_millis(350)).await;
    let disk = fs::metadata(&file)
        .unwrap()
        .modified()
        .unwrap()
        .duration_since(SystemTime::UNIX_EPOCH)
        .unwrap()
        .as_millis();
    println!("disk {disk}");
    for (p, t) in watcher.collect_time_info_entries().0 {
        if p == file.as_str() {
            println!("snapshot {t:?}");
        }
    }
    watcher.close().await.unwrap();
    println!("closed");
}
