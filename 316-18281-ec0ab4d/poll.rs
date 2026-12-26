use rspack_paths::{AssertUtf8, InternedPath};
use rspack_util::fx_hash::FxHashSet;
use rspack_watcher::{EventAggregateHandler, EventHandler, FsWatcher, FsWatcherOptions};
use std::{
    fs,
    iter::{empty, once},
    os::unix::fs::PermissionsExt,
    time::{Duration, SystemTime},
};
use tokio::time::sleep;

struct Log;
fn record(event: &str, path: &str) {
    println!("{} {}", event, path.rsplit('/').next().unwrap());
}

impl EventHandler for Log {
    fn on_change(&self, p: String) -> rspack_error::Result<()> {
        record("change", &p);
        Ok(())
    }
    fn on_context_remove(&self, p: String) -> rspack_error::Result<()> {
        record("context-remove", &p);
        Ok(())
    }
    fn on_delete(&self, p: String) -> rspack_error::Result<()> {
        record("delete", &p);
        Ok(())
    }
}
impl EventAggregateHandler for Log {
    fn on_event_handle(&self, changed: FxHashSet<String>, deleted: FxHashSet<String>) {
        for p in changed {
            record("aggregate", &p);
        }
        for p in deleted {
            record("deleted", &p);
        }
    }
    fn on_error(&self, err: rspack_error::Error) {
        eprintln!("{err}");
        std::process::exit(1);
    }
}

#[tokio::main(flavor = "current_thread")]
async fn main() {
    let tmp = tempfile::tempdir().unwrap();
    let src = tmp.path().canonicalize().unwrap().assert_utf8().join("src");
    let child = src.join("child");
    let file = child.join("index.js");
    fs::create_dir_all(&child).unwrap();
    fs::write(&file, "export default 1;").unwrap();
    let watcher = FsWatcher::new(
        FsWatcherOptions {
            poll_interval: Some(30),
            aggregate_timeout: Some(40),
            ..Default::default()
        },
        Default::default(),
    );
    let ctx = InternedPath::from(src.as_path());
    watcher
        .watch(
            (empty(), empty()),
            (once(ctx.clone()), empty()),
            (empty(), empty()),
            SystemTime::now(),
            Box::new(Log),
            Box::new(Log),
        )
        .await;
    let tracked = || {
        watcher
            .collect_time_info_entries()
            .0
            .iter()
            .any(|(p, _)| p == file.as_str())
    };
    let quiet = Duration::from_millis(400);
    sleep(quiet).await;
    assert!(tracked());
    println!("locked");
    fs::set_permissions(&child, fs::Permissions::from_mode(0o111)).unwrap();
    assert_eq!(
        fs::read_dir(&child).unwrap_err().kind(),
        std::io::ErrorKind::PermissionDenied
    );
    assert!(
        fs::read_dir(&src)
            .unwrap()
            .any(|p| p.unwrap().file_name() == "child")
    );
    for _ in 0..100 {
        if !tracked() {
            break;
        }
        sleep(Duration::from_millis(30)).await;
    }
    sleep(quiet).await;
    println!("tracked {}", tracked());
    println!("restored");
    fs::set_permissions(&child, fs::Permissions::from_mode(0o755)).unwrap();
    sleep(quiet).await;
    assert!(tracked());
    watcher
        .watch(
            (empty(), empty()),
            (empty(), once(ctx)),
            (empty(), empty()),
            SystemTime::now(),
            Box::new(Log),
            Box::new(Log),
        )
        .await;
    assert_eq!(watcher.index_sizes(), (0, 0));
    watcher.close().await.unwrap();
}
