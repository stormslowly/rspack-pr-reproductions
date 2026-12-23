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
    use std::os::unix::fs::PermissionsExt;
    let tmp = tempfile::tempdir().unwrap();
    let dir = tmp.path().canonicalize().unwrap().assert_utf8();
    let file = dir.join("theme.js");
    let args: Vec<_> = std::env::args().collect();
    let deny = args[1] == "denied";
    let poll = args[2] == "poll";
    let watcher = FsWatcher::new(
        FsWatcherOptions {
            poll_interval: poll.then_some(350),
            aggregate_timeout: Some(25),
            follow_symlinks: false,
        },
        FsWatcherIgnored::None,
    );

    fs::write(&file, "v1").unwrap();
    fs::File::open(&file)
        .unwrap()
        .set_modified(SystemTime::now() - Duration::from_secs(60))
        .unwrap();
    let start = SystemTime::now();
    assert_eq!(fs::read_to_string(&file).unwrap(), "v1");
    sleep(Duration::from_millis(40)).await;
    fs::write(&file, "v2").unwrap();
    if deny {
        fs::set_permissions(&dir, fs::Permissions::from_mode(0o600)).unwrap();
        assert_eq!(
            fs::symlink_metadata(&file).unwrap_err().kind(),
            std::io::ErrorKind::PermissionDenied
        );
    }
    assert!(
        fs::read_dir(&dir)
            .unwrap()
            .any(|item| item.unwrap().file_name() == "theme.js")
    );
    println!("register");
    watcher
        .watch(
            ([InternedPath::from(&file)].into_iter(), empty()),
            (empty(), empty()),
            (empty(), empty()),
            start,
            Box::new(Log),
            Box::new(Log),
        )
        .await;
    sleep(Duration::from_millis(80)).await;
    println!("restore");
    if deny {
        fs::set_permissions(&dir, fs::Permissions::from_mode(0o700)).unwrap();
    }
    assert_eq!(fs::read_to_string(&file).unwrap(), "v2");
    sleep(Duration::from_millis(1300)).await;
    let stamp = fs::metadata(&file)
        .unwrap()
        .modified()
        .unwrap()
        .duration_since(SystemTime::UNIX_EPOCH)
        .unwrap()
        .as_millis();
    println!("disk {stamp}");
    let (files, _) = watcher.collect_time_info_entries();
    println!(
        "snapshot {:?}",
        files
            .into_iter()
            .find(|(p, _)| p == file.as_str())
            .map(|(_, e)| e)
    );
    println!("edit");
    fs::write(&file, "v3").unwrap();
    sleep(Duration::from_millis(620)).await;
    println!("delete");
    fs::remove_file(&file).unwrap();
    sleep(Duration::from_millis(620)).await;
    watcher.close().await.unwrap();
    println!("closed");
}
