use rspack_paths::{AssertUtf8, InternedPath};
use rspack_util::fx_hash::FxHashSet;
use rspack_watcher::{
    EventAggregateHandler, EventHandler, FsWatcher, FsWatcherOptions, TimeInfoEntry,
};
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
    fn push(&self, kind: &str, path: &str) {
        self.0
            .lock()
            .unwrap()
            .push(format!("{}:{}", kind, path.rsplit('/').next().unwrap()));
    }
    fn drain(&self, step: &str) {
        println!(
            "{} {:?}",
            step,
            std::mem::take(&mut *self.0.lock().unwrap())
        );
    }
}
impl EventHandler for Log {
    fn on_change(&self, path: String) -> rspack_error::Result<()> {
        self.push("raw", &path);
        Ok(())
    }
    fn on_delete(&self, path: String) -> rspack_error::Result<()> {
        self.push("remove", &path);
        Ok(())
    }
}
impl EventAggregateHandler for Log {
    fn on_event_handle(&self, changed: FxHashSet<String>, deleted: FxHashSet<String>) {
        assert!(deleted.is_empty());
        let mut paths = changed.into_iter().collect::<Vec<_>>();
        paths.sort();
        for path in paths {
            self.push("aggregate", &path);
        }
    }
    fn on_error(&self, error: rspack_error::Error) {
        eprintln!("{error}");
        std::process::exit(1);
    }
}
#[tokio::main(flavor = "current_thread")]
async fn main() {
    let mode = std::env::args().nth(1).unwrap();
    let tmp = tempfile::tempdir().unwrap();
    let root = tmp.path().canonicalize().unwrap().assert_utf8();
    let dir = InternedPath::from(root.join("dir"));
    fs::create_dir(dir.as_path()).unwrap();
    let file = fs::File::open(dir.as_path()).unwrap();
    let old = UNIX_EPOCH + Duration::from_secs(1600000000);
    file.set_modified(old).unwrap();
    sleep(Duration::from_millis(2300)).await;
    let watcher = FsWatcher::new(
        FsWatcherOptions {
            aggregate_timeout: Some(40),
            ..Default::default()
        },
        Default::default(),
    );
    let quiet = Duration::from_millis(350);
    let log = Log::default();
    let first_file = mode == "file-first";
    let add = |as_file: bool, start, drop_missing: bool| {
        watcher.watch(
            (as_file.then_some(dir.clone()).into_iter(), empty()),
            (empty(), empty()),
            (
                (!as_file).then_some(dir.clone()).into_iter(),
                drop_missing.then_some(dir.clone()).into_iter(),
            ),
            start,
            Box::new(log.clone()),
            Box::new(log.clone()),
        )
    };
    add(first_file, SystemTime::now(), false).await;
    sleep(quiet).await;
    log.drain("initial");
    let check = || {
        assert!(
            watcher
                .collect_time_info_entries()
                .0
                .iter()
                .any(|(p, e)| p == dir.as_str() && *e == TimeInfoEntry::ExistenceOnlyTimeEntry)
        )
    };
    check();
    let start = SystemTime::now();
    sleep(Duration::from_millis(30)).await;
    if mode != "quiet" {
        file.set_modified(old + Duration::from_secs(60)).unwrap();
    }
    sleep(quiet).await;
    log.drain("native");
    add(!first_file, start, mode == "switch").await;
    sleep(quiet).await;
    log.drain("attach");
    check();
    file.set_modified(old + Duration::from_secs(120)).unwrap();
    sleep(quiet).await;
    log.drain("edit");
    watcher
        .watch(
            (empty(), once(dir.clone())),
            (empty(), empty()),
            (empty(), (mode != "switch").then_some(dir).into_iter()),
            SystemTime::now(),
            Box::new(log.clone()),
            Box::new(log.clone()),
        )
        .await;
    assert_eq!(watcher.index_sizes(), (0, 0));
    watcher.close().await.unwrap();
}
