use rspack_paths::{AssertUtf8, InternedPath, Utf8Path};
use rspack_util::fx_hash::FxHashSet;
use rspack_watcher::{EventAggregateHandler, EventHandler, FsWatcher, FsWatcherOptions};
use std::{
    fs,
    iter::{empty, once},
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
fn native() -> bool {
    std::env::var_os("NATIVE").is_some()
}
async fn settle() {
    sleep(Duration::from_millis(if native() { 3000 } else { 300 })).await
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
    let keep = src.join("keep.js");
    fs::write(&keep, "keep").unwrap();
    age(&keep, 0);
    age(&src, 0);
    age(&sub, 0);
    let w = FsWatcher::new(
        FsWatcherOptions {
            aggregate_timeout: Some(30),
            poll_interval: (!native()).then_some(600_000),
            ..Default::default()
        },
        Default::default(),
    );
    let log = Log::default();
    settle().await;
    let start = SystemTime::now();
    w.watch(
        (once(path(&keep)), empty()),
        (empty(), empty()),
        (empty(), empty()),
        start,
        Box::new(log.clone()),
        Box::new(log.clone()),
    )
    .await;
    settle().await;
    log.dump("initial");
    let since = SystemTime::now();
    sleep(Duration::from_millis(40)).await;
    let parent = fs::metadata(&src).unwrap().modified().unwrap();
    fs::remove_file(&item).unwrap();
    age(&sub, 30);
    assert_eq!(parent, fs::metadata(&src).unwrap().modified().unwrap());
    if !native() {
        w.trigger_event(&path(&sub), rspack_watcher::FsEventKind::Change);
    }
    settle().await;
    log.dump("live");
    w.watch(
        (empty(), empty()),
        (once(path(&src)), empty()),
        (empty(), empty()),
        since,
        Box::new(log.clone()),
        Box::new(log.clone()),
    )
    .await;
    settle().await;
    log.dump("attach");
    let (_, dirs) = w.collect_time_info_entries();
    let (_, rspack_watcher::TimeInfoEntry::OnlySafeTimeEntry { safe_time }) =
        dirs.iter().find(|(p, _)| p == src.as_str()).unwrap()
    else {
        panic!("missing context safe time")
    };
    println!(
        "current {}",
        u128::from(*safe_time) >= since.duration_since(UNIX_EPOCH).unwrap().as_millis()
    );
    age(&sub, 60);
    if !native() {
        w.trigger_event(&path(&sub), rspack_watcher::FsEventKind::Change);
    }
    settle().await;
    log.dump("control");
    w.close().await.unwrap();
}
