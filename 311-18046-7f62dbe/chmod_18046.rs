use rspack_paths::{AssertUtf8, InternedPath, Utf8Path};
use rspack_util::fx_hash::FxHashSet;
use rspack_watcher::{EventAggregateHandler, EventHandler, FsWatcher, FsWatcherOptions};
use std::{
    fs,
    iter::{empty, once},
    os::unix::fs::PermissionsExt,
    sync::{Arc, Mutex},
    time::{Duration, SystemTime, UNIX_EPOCH},
};
use tokio::time::sleep;
#[derive(Clone, Default)]
struct Log(Arc<Mutex<Vec<String>>>);
impl Log {
    fn add(&self, kind: &str, p: &str) {
        self.0
            .lock()
            .unwrap()
            .push(format!("{kind}:{}", p.rsplit('/').next().unwrap()));
    }
    fn dump(&self, step: &str) {
        println!("{step} {:?}", std::mem::take(&mut *self.0.lock().unwrap()));
    }
}
impl EventAggregateHandler for Log {
    fn on_event_handle(&self, c: FxHashSet<String>, r: FxHashSet<String>) {
        for p in c {
            self.add("changed", &p)
        }
        for p in r {
            self.add("removed", &p)
        }
    }
    fn on_error(&self, e: rspack_error::Error) {
        eprintln!("{e}");
        std::process::exit(1)
    }
}
impl EventHandler for Log {
    fn on_change(&self, p: String) -> rspack_error::Result<()> {
        self.add("change", &p);
        Ok(())
    }
    fn on_delete(&self, p: String) -> rspack_error::Result<()> {
        self.add("delete", &p);
        Ok(())
    }
}
fn age(p: &Utf8Path, n: u64) {
    fs::File::open(p)
        .unwrap()
        .set_modified(UNIX_EPOCH + Duration::from_secs(1600000000 + n))
        .unwrap();
}
fn path(p: &Utf8Path) -> InternedPath {
    InternedPath::from(p)
}
async fn settle() {
    sleep(Duration::from_millis(3000)).await
}
#[tokio::main(flavor = "current_thread")]
async fn main() {
    let tmp = tempfile::tempdir().unwrap();
    let root = tmp.path().canonicalize().unwrap().assert_utf8();
    let src = root.join("src");
    let sub = src.join("generated");
    fs::create_dir_all(&sub).unwrap();
    let item = sub.join("item.js");
    fs::write(&item, "old").unwrap();
    age(&item, 0);
    age(&sub, 0);
    let w = FsWatcher::new(
        FsWatcherOptions {
            aggregate_timeout: Some(30),
            ..Default::default()
        },
        Default::default(),
    );
    let log = Log::default();
    settle().await;
    let start = SystemTime::now();
    w.watch(
        (empty(), empty()),
        (once(path(&sub)), empty()),
        (empty(), empty()),
        start,
        Box::new(log.clone()),
        Box::new(log.clone()),
    )
    .await;
    settle().await;
    log.dump("initial");
    let before = fs::metadata(&sub).unwrap();
    assert_eq!(fs::read(&item).unwrap(), b"old");
    fs::set_permissions(&sub, fs::Permissions::from_mode(0o600)).unwrap();
    assert_eq!(
        fs::read(&item).unwrap_err().kind(),
        std::io::ErrorKind::PermissionDenied
    );
    assert_eq!(
        before.modified().unwrap(),
        fs::metadata(&sub).unwrap().modified().unwrap()
    );
    settle().await;
    log.dump("live");
    let (files, _) = w.collect_time_info_entries();
    assert!(files.iter().any(
        |(p, e)| p == item.as_str() && matches!(e, rspack_watcher::TimeInfoEntry::Entry { .. })
    ));
    fs::set_permissions(&sub, fs::Permissions::from_mode(0o700)).unwrap();
    assert_eq!(fs::read(&item).unwrap(), b"old");
    settle().await;
    log.dump("restore");
    age(&sub, 60);
    settle().await;
    log.dump("control");
    w.close().await.unwrap();
}
