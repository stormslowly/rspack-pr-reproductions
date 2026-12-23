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
    use std::os::unix::fs::{MetadataExt, PermissionsExt};
    use tokio::sync::Notify;
    let tmp = tempfile::tempdir().unwrap();
    let root = tmp.path().canonicalize().unwrap().assert_utf8();
    let sibling = root.join("sibling.js");
    let file = root.join("theme.js");
    let theme = InternedPath::from(&file);
    let mode = std::env::args().nth(1).unwrap();
    let deny = mode != "readable";
    let armed = Arc::new(AtomicBool::new(false));
    let entered = Arc::new(Notify::new());
    let release = Arc::new(Notify::new());
    let flag = armed.clone();
    let started = entered.clone();
    let resume = release.clone();
    fs::write(&sibling, "before").unwrap();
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
            poll_interval: Some(500),
            aggregate_timeout: Some(40),
            follow_symlinks: false,
        },
        ignored,
    );
    watcher
        .watch(
            (empty(), empty()),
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
    if mode != "idle" {
        armed.store(true, Ordering::SeqCst);
        let held = tokio::time::timeout(Duration::from_millis(650), entered.notified())
            .await
            .is_ok();
        println!("held {held}");
    }
    fs::write(&file, "generated").unwrap();
    assert_eq!(fs::read_to_string(&file).unwrap(), "generated");
    let opened = fs::File::open(&file).unwrap();
    sleep(Duration::from_millis(60)).await;
    if deny {
        fs::set_permissions(&root, fs::Permissions::from_mode(0o600)).unwrap();
        assert_eq!(
            fs::symlink_metadata(&file).unwrap_err().kind(),
            std::io::ErrorKind::PermissionDenied
        );
        assert!(
            fs::read_dir(&root)
                .unwrap()
                .any(|item| item.unwrap().file_name() == "theme.js")
        );
    }
    println!("register");
    watcher
        .watch(
            ([theme.clone()].into_iter(), empty()),
            (empty(), empty()),
            (empty(), [theme].into_iter()),
            start,
            Box::new(Log),
            Box::new(Log),
        )
        .await;
    sleep(Duration::from_millis(70)).await;
    println!("release");
    release.notify_one();
    sleep(Duration::from_millis(130)).await;
    if deny {
        fs::set_permissions(&root, fs::Permissions::from_mode(0o700)).unwrap();
    }
    assert_eq!(
        opened.metadata().unwrap().ino(),
        fs::metadata(&file).unwrap().ino()
    );
    println!("present");
    sleep(Duration::from_millis(850)).await;
    let (files, _) = watcher.collect_time_info_entries();
    println!(
        "snapshot {:?}",
        files
            .into_iter()
            .find(|(p, _)| p == file.as_str())
            .map(|(_, v)| v)
    );
    println!("delete");
    fs::remove_file(&file).unwrap();
    sleep(Duration::from_millis(720)).await;
    watcher.close().await.unwrap();
    println!("closed");
}
