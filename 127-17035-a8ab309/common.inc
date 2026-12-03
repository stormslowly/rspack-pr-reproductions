use std::{fs, path::Path, time::Duration};
use tokio::sync::Notify;
struct Fixture {
    _temp: tempfile::TempDir,
    root: InternedPath,
    ready: std::path::PathBuf,
    switch: InternedPath,
    file: InternedPath,
    marker: std::path::PathBuf,
}
fn fixture() -> Fixture {
    let temp = tempfile::tempdir().unwrap();
    let base = temp.path().canonicalize().unwrap();
    let watched = base.join("project");
    let ready = base.join("prepared");
    fs::create_dir(&watched).unwrap();
    fs::create_dir(&ready).unwrap();
    fs::write(ready.join("scan-marker"), "marker").unwrap();
    let root = watched.join("generated");
    let switch = watched.join("switch.js");
    fs::write(&switch, "old").unwrap();
    fs::File::open(&switch)
        .unwrap()
        .set_modified(SystemTime::now() - Duration::from_secs(90))
        .unwrap();
    Fixture {
        _temp: temp,
        ready,
        switch: switch.into(),
        file: root.join("new.js").into(),
        marker: root.join("scan-marker"),
        root: root.into(),
    }
}
struct Gate {
    entered: Notify,
    release: Notify,
    used: AtomicBool,
}
fn gate(marker: std::path::PathBuf) -> (Arc<Gate>, FsWatcherIgnored) {
    let g = Arc::new(Gate {
        entered: Notify::new(),
        release: Notify::new(),
        used: AtomicBool::new(false),
    });
    let inner = Arc::clone(&g);
    let predicate = FsWatcherIgnored::Function(Arc::new(move |candidate| {
        let pause = Path::new(&candidate) == marker && !inner.used.swap(true, Ordering::AcqRel);
        let g = Arc::clone(&inner);
        Box::pin(async move {
            if pause {
                g.entered.notify_one();
                g.release.notified().await;
            }
            false
        })
    }));
    (g, predicate)
}
async fn until(f: impl Fn() -> bool, label: &str) {
    tokio::time::timeout(Duration::from_secs(5), async {
        while !f() {
            tokio::time::sleep(Duration::from_millis(10)).await;
        }
    })
    .await
    .expect(label);
}
