use std::{
    sync::{Arc, Weak, mpsc},
    time::{Duration, SystemTime},
};

use rspack_paths::InternedPath;
use rspack_util::fx_hash::FxHashSet;
use rspack_watcher::{EventAggregateHandler, EventHandler, FsWatcher};

struct Handler {
    watcher: Weak<FsWatcher>,
    progress: mpsc::Sender<&'static str>,
    file: String,
}

impl EventHandler for Handler {}

impl EventAggregateHandler for Handler {
    fn on_event_handle(&self, changed: FxHashSet<String>, _: FxHashSet<String>) {
        if !changed.contains(&self.file) {
            return;
        }
        let watcher = self.watcher.upgrade().unwrap();
        self.progress.send("entered").unwrap();
        let (files, _) = watcher.collect_time_info_entries();
        assert!(files.iter().any(|(path, _)| path == &self.file));
        self.progress.send("returned").unwrap();
    }

    fn on_error(&self, error: rspack_error::Error) {
        panic!("watch failed: {error}");
    }
}

fn main() {
    let rt = tokio::runtime::Builder::new_current_thread()
        .enable_all()
        .build()
        .unwrap();
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().canonicalize().unwrap().join("entry.js");
    let file = path.to_str().unwrap().to_owned();
    let watcher = Arc::new(FsWatcher::new(Default::default(), Default::default()));
    let (tx, rx) = mpsc::channel();
    let handler = || Handler {
        watcher: Arc::downgrade(&watcher),
        progress: tx.clone(),
        file: file.clone(),
    };
    rt.block_on(watcher.watch(
        (std::iter::empty(), std::iter::empty()),
        (std::iter::empty(), std::iter::empty()),
        (
            std::iter::once(InternedPath::from(file.clone())),
            std::iter::empty(),
        ),
        SystemTime::now(),
        Box::new(handler()),
        Box::new(handler()),
    ));
    assert!(
        watcher
            .collect_time_info_entries()
            .0
            .iter()
            .any(|(p, _)| p == &file)
    );
    std::fs::write(path, "export default 1;").unwrap();
    assert_eq!(rx.recv_timeout(Duration::from_secs(5)).unwrap(), "entered");
    let snapshot = rx.recv_timeout(Duration::from_secs(2));
    let close =
        rt.block_on(async { tokio::time::timeout(Duration::from_secs(2), watcher.close()).await });
    match (snapshot, close) {
        (Ok("returned"), Ok(Ok(()))) => println!("entered snapshot=returned close=returned"),
        (Err(mpsc::RecvTimeoutError::Timeout), Err(_)) => {
            println!("entered snapshot=timeout close=timeout")
        }
        other => panic!("unexpected result: {other:?}"),
    }
}
