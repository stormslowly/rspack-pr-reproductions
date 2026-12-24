use rspack_paths::{AssertUtf8, InternedPath};
use rspack_util::fx_hash::FxHashSet;
use rspack_watcher::{
    EventAggregateHandler, EventHandler, FsWatcher, FsWatcherOptions, TimeInfoEntry,
};
use std::{
    fs,
    sync::{Arc, Mutex},
    time::{Duration, SystemTime},
};
use tokio::time::{Instant, sleep};

#[derive(Clone, Default)]
struct Events(Arc<Mutex<Vec<String>>>);
impl Events {
    fn push(&self, kind: &str, path: &str) {
        let dir = path.rsplit('/').nth(1).unwrap();
        self.0.lock().unwrap().push(format!("{kind}:{dir}"));
    }
    fn take(&self) -> Vec<String> {
        std::mem::take(&mut *self.0.lock().unwrap())
    }
    async fn wait(&self, key: &str) {
        let start = Instant::now();
        while !self.0.lock().unwrap().iter().any(|e| e == key) {
            assert!(
                start.elapsed() < Duration::from_secs(10),
                "missing {key}, got {:?}",
                self.0.lock().unwrap()
            );
            sleep(Duration::from_millis(20)).await;
        }
        sleep(Duration::from_millis(400)).await;
    }
}
impl EventHandler for Events {
    fn on_change(&self, p: String) -> rspack_error::Result<()> {
        self.push("change", &p);
        Ok(())
    }
    fn on_delete(&self, p: String) -> rspack_error::Result<()> {
        self.push("remove", &p);
        Ok(())
    }
}
impl EventAggregateHandler for Events {
    fn on_event_handle(&self, changed: FxHashSet<String>, deleted: FxHashSet<String>) {
        for p in changed {
            self.push("agg", &p);
        }
        for p in deleted {
            self.push("aggRemove", &p);
        }
    }
    fn on_error(&self, err: rspack_error::Error) {
        self.0.lock().unwrap().push(format!("error:{err}"));
    }
}
#[tokio::main]
async fn main() {
    let temp = tempfile::tempdir().unwrap();
    let root = temp.path().canonicalize().unwrap().assert_utf8();
    let pkg = root.join("workspace/pkg");
    let target = root.join("store/target");
    let staged = root.join("workspace/staged");
    let other = tempfile::tempdir_in(std::env::var_os("HOME").unwrap()).unwrap();
    let control = other
        .path()
        .canonicalize()
        .unwrap()
        .assert_utf8()
        .join("control");
    assert_ne!(
        root.as_str().split('/').nth(1),
        control.as_str().split('/').nth(1)
    );
    for dir in [&pkg, &target, &control] {
        fs::create_dir_all(dir).unwrap();
        fs::write(dir.join("index.js"), "initial").unwrap();
        fs::File::open(dir.join("index.js"))
            .unwrap()
            .set_modified(SystemTime::now() - Duration::from_secs(60))
            .unwrap();
    }
    std::os::unix::fs::symlink(&target, &staged).unwrap();
    let swap = || {
        assert!(
            std::process::Command::new(std::env::var_os("SWAP_EXE").unwrap())
                .arg(&pkg)
                .arg(&staged)
                .status()
                .unwrap()
                .success()
        )
    };
    let initial = std::env::args().nth(1).as_deref() == Some("initial");
    if initial {
        swap();
    }
    let events = Events::default();
    let watcher = FsWatcher::new(
        FsWatcherOptions {
            aggregate_timeout: Some(50),
            follow_symlinks: false,
            ..Default::default()
        },
        Default::default(),
    );
    let file = InternedPath::from(pkg.join("index.js"));
    let check = control.join("index.js");
    let empty = || std::iter::empty();
    watcher
        .watch(
            (
                [file.clone(), InternedPath::from(&check)].into_iter(),
                empty(),
            ),
            (empty(), empty()),
            (empty(), empty()),
            SystemTime::now(),
            Box::new(events.clone()),
            Box::new(events.clone()),
        )
        .await;
    let present = || {
        watcher
            .collect_time_info_entries()
            .0
            .iter()
            .any(|(name, val)| name == file.as_str() && matches!(val, TimeInfoEntry::Entry { .. }))
    };
    assert!(present());
    fs::write(&check, "ready").unwrap();
    events.wait("agg:control").await;
    events.take();
    if !initial {
        swap();
        events.wait("agg:pkg").await;
        println!("swap {:?}", events.take());
    }
    fs::write(target.join("index.js"), "new").unwrap();
    events.wait("agg:pkg").await;
    println!("target {:?}", events.take());
    assert!(present());
    fs::remove_file(&pkg).unwrap();
    assert!(!pkg.exists() && target.join("index.js").exists());
    sleep(Duration::from_millis(1000)).await;
    fs::write(&check, "after unlink").unwrap();
    events.wait("agg:control").await;
    sleep(Duration::from_millis(1000)).await;
    println!("present={} {:?}", present(), events.take());
    watcher.close().await.unwrap();
}
