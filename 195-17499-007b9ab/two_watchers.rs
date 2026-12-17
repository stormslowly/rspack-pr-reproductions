use rspack_paths::{AssertUtf8, InternedPath};
use rspack_util::fx_hash::FxHashSet;
use rspack_watcher::{EventAggregateHandler, EventHandler, FsWatcher, FsWatcherOptions};
use std::{
    fs,
    iter::empty,
    os::unix::fs::symlink,
    sync::mpsc::{Sender, channel},
    time::{Duration, SystemTime},
};

struct Probe(Sender<Result<FxHashSet<String>, String>>);
impl EventHandler for Probe {}
impl EventAggregateHandler for Probe {
    fn on_event_handle(&self, changed: FxHashSet<String>, _: FxHashSet<String>) {
        self.0.send(Ok(changed)).unwrap();
    }
    fn on_error(&self, err: rspack_error::Error) {
        self.0.send(Err(err.to_string())).unwrap();
    }
}

async fn watch(
    watcher: &FsWatcher,
    path: InternedPath,
) -> std::sync::mpsc::Receiver<Result<FxHashSet<String>, String>> {
    let (tx, rx) = channel();
    watcher
        .watch(
            (empty(), empty()),
            ([path].into_iter(), empty()),
            (empty(), empty()),
            SystemTime::now() + Duration::from_secs(60),
            Box::new(Probe(tx.clone())),
            Box::new(Probe(tx)),
        )
        .await;
    rx
}

#[tokio::main(flavor = "current_thread")]
async fn main() {
    let count: usize = std::env::args().nth(1).unwrap().parse().unwrap();
    let temp = tempfile::tempdir().unwrap();
    let root = temp.path().canonicalize().unwrap().assert_utf8();
    let a = root.join("a");
    let b = root.join("b");
    fs::create_dir(&a).unwrap();
    fs::create_dir(&b).unwrap();
    let source = b.join("source.js");
    fs::write(&source, "before").unwrap();
    for i in 0..count {
        let pkg = root.join(format!("pkg{i}"));
        fs::create_dir(&pkg).unwrap();
        symlink(pkg, a.join(format!("pkg{i}"))).unwrap();
    }
    let first = FsWatcher::new(
        FsWatcherOptions {
            follow_symlinks: true,
            ..Default::default()
        },
        Default::default(),
    );
    let first_rx = watch(&first, InternedPath::from(a.as_path())).await;
    fs::write(a.join("source.js"), "alive").unwrap();
    assert!(
        first_rx
            .recv_timeout(Duration::from_secs(3))
            .unwrap()
            .unwrap()
            .contains(a.as_str())
    );
    let second = FsWatcher::new(FsWatcherOptions::default(), Default::default());
    let rx = watch(&second, InternedPath::from(b.as_path())).await;
    // Registration errors reach on_error before watch() returns.
    match rx.try_recv() {
        Err(std::sync::mpsc::TryRecvError::Empty) => {
            fs::write(&source, "after").unwrap();
            let paths = rx.recv_timeout(Duration::from_secs(3)).unwrap().unwrap();
            assert!(paths.contains(b.as_str()));
            println!("links={count} second=changed");
        }
        Ok(Err(err)) => {
            assert!(err.contains("OS file watch limit reached"), "{err}");
            println!("links={count} second=MaxFilesWatch");
        }
        other => panic!("unexpected subscription result: {other:?}"),
    }
    second.close().await.unwrap();
    first.close().await.unwrap();
}
