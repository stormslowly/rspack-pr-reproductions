use std::{
    fs, iter,
    os::unix::fs::symlink,
    time::{Duration, SystemTime},
};

use rspack_paths::{AssertUtf8, InternedPath};
use rspack_util::fx_hash::FxHashSet;
use rspack_watcher::{EventAggregateHandler, EventHandler, FsWatcher, FsWatcherOptions};
use tokio::sync::mpsc;

struct Report(mpsc::UnboundedSender<FxHashSet<String>>);
impl EventHandler for Report {}
impl EventAggregateHandler for Report {
    fn on_event_handle(&self, changes: FxHashSet<String>, _: FxHashSet<String>) {
        let _ = self.0.send(changes);
    }
    fn on_error(&self, error: rspack_error::Error) {
        panic!("watch failed: {error}");
    }
}

async fn wait_for(rx: &mut mpsc::UnboundedReceiver<FxHashSet<String>>, path: &str) -> bool {
    tokio::time::timeout(Duration::from_secs(2), async {
        while let Some(changes) = rx.recv().await {
            if changes.contains(path) {
                return true;
            }
        }
        false
    })
    .await
    .unwrap_or(false)
}

#[tokio::main(flavor = "current_thread")]
async fn main() {
    let fixture = tempfile::tempdir().unwrap();
    let root = fs::canonicalize(fixture.path()).unwrap().assert_utf8();
    let real = root.join("real");
    let project = root.join("project");
    fs::create_dir(&real).unwrap();
    fs::create_dir(&project).unwrap();
    let entry = real.join("entry.js");
    let first_edit = root.join("first-edit");
    let second_edit = root.join("second-edit");
    for (path, contents, seconds) in [
        (&entry, "initial", 1),
        (&first_edit, "first edit", 2),
        (&second_edit, "second edit", 3),
    ] {
        fs::write(path, contents).unwrap();
        fs::File::open(path)
            .unwrap()
            .set_modified(SystemTime::UNIX_EPOCH + Duration::from_secs(seconds))
            .unwrap();
    }
    let linked = project.join("link");
    let barrier = project.join("barrier.js");
    let control = project.join("control.js");
    let (tx, mut rx) = mpsc::unbounded_channel();
    let watcher = FsWatcher::new(
        FsWatcherOptions {
            aggregate_timeout: Some(10),
            ..Default::default()
        },
        Default::default(),
    );
    watcher
        .watch(
            (
                [&entry, &barrier, &control]
                    .into_iter()
                    .map(|p| InternedPath::from(p.as_path())),
                iter::empty(),
            ),
            (iter::empty(), iter::empty()),
            (
                iter::once(InternedPath::from(linked.join("optional.js"))),
                iter::empty(),
            ),
            SystemTime::now(),
            Box::new(Report(tx.clone())),
            Box::new(Report(tx)),
        )
        .await;
    fs::rename(first_edit, &entry).unwrap();
    assert!(wait_for(&mut rx, entry.as_str()).await);
    symlink(&real, &linked).unwrap();
    fs::write(&barrier, "after symlink creation").unwrap();
    assert!(wait_for(&mut rx, barrier.as_str()).await);
    fs::rename(second_edit, &entry).unwrap();
    let delivered = wait_for(&mut rx, entry.as_str()).await;
    fs::write(&control, "still running").unwrap();
    assert!(wait_for(&mut rx, control.as_str()).await);
    watcher.close().await.unwrap();
    println!("before=true after={delivered} control=true");
}
