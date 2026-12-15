use std::{
    fs,
    os::unix::fs::{MetadataExt, symlink},
    path::Path,
    sync::{Arc, Mutex},
    time::{Duration, SystemTime},
};

use rspack_paths::{AssertUtf8, InternedPath};
use rspack_util::fx_hash::FxHashSet;
use rspack_watcher::{EventAggregateHandler, EventHandler, FsWatcher, FsWatcherOptions};

#[derive(Clone, Default)]
struct Events(Arc<Mutex<(FxHashSet<String>, FxHashSet<String>)>>);

impl EventAggregateHandler for Events {
    fn on_event_handle(&self, changed: FxHashSet<String>, removed: FxHashSet<String>) {
        let mut guard = self.0.lock().unwrap();
        guard.0.extend(changed);
        guard.1.extend(removed);
    }

    fn on_error(&self, err: rspack_error::Error) {
        panic!("watch failed: {err}");
    }
}

impl EventHandler for Events {}

impl Events {
    fn has_changed(&self, path: &Path) -> bool {
        self.0.lock().unwrap().0.contains(path.to_str().unwrap())
    }

    fn has_removed(&self, path: &Path) -> bool {
        self.0.lock().unwrap().1.contains(path.to_str().unwrap())
    }

    fn clear(&self) {
        let mut guard = self.0.lock().unwrap();
        guard.0.clear();
        guard.1.clear();
    }

    async fn wait_removed(&self, path: &Path) -> bool {
        for _ in 0..100 {
            if self.has_removed(path) {
                return true;
            }
            tokio::time::sleep(Duration::from_millis(20)).await;
        }
        false
    }

    async fn wait_changed(&self, paths: &[&Path]) {
        for _ in 0..100 {
            if paths.iter().all(|path| self.has_changed(path)) {
                break;
            }
            tokio::time::sleep(Duration::from_millis(20)).await;
        }
        tokio::time::sleep(Duration::from_millis(150)).await;
    }
}

fn watched_ino(ino: u64) -> bool {
    let needle = format!("ino:{ino:x}");
    fs::read_dir("/proc/self/fdinfo")
        .unwrap()
        .flatten()
        .any(|entry| {
            fs::read_to_string(entry.path()).is_ok_and(|text| {
                text.lines().any(|line| {
                    line.starts_with("inotify ")
                        && line.split_whitespace().any(|word| word == needle)
                })
            })
        })
}

fn watched(dir: &Path) -> bool {
    watched_ino(fs::metadata(dir).unwrap().ino())
}

#[tokio::main(flavor = "current_thread")]
async fn main() {
    let temp = tempfile::tempdir().unwrap();
    let root = temp.path().canonicalize().unwrap();
    let app = root.join("app");
    let external = root.join("external");
    let pkg = external.join("pkg");
    let link = app.join("link");
    let control = app.join("control.js");

    fs::create_dir(&app).unwrap();
    fs::create_dir_all(&pkg).unwrap();
    fs::write(&control, "0").unwrap();
    symlink(&pkg, &link).unwrap();

    let watcher = FsWatcher::new(
        FsWatcherOptions {
            follow_symlinks: true,
            aggregate_timeout: Some(40),
            ..Default::default()
        },
        Default::default(),
    );
    let events = Events::default();
    let link_path = InternedPath::from(link.clone().assert_utf8());
    let control_path = InternedPath::from(control.clone().assert_utf8());

    let register = |files: (Vec<InternedPath>, Vec<InternedPath>),
                    dirs: (Vec<InternedPath>, Vec<InternedPath>),
                    missing: (Vec<InternedPath>, Vec<InternedPath>)| {
        watcher.watch(
            (files.0.into_iter(), files.1.into_iter()),
            (dirs.0.into_iter(), dirs.1.into_iter()),
            (missing.0.into_iter(), missing.1.into_iter()),
            SystemTime::now() + Duration::from_secs(60),
            Box::new(events.clone()),
            Box::new(events.clone()),
        )
    };

    register(
        (vec![control_path], vec![]),
        (vec![link_path.clone()], vec![]),
        (vec![], vec![]),
    )
    .await;

    for _ in 0..100 {
        if watched(&pkg) {
            break;
        }
        tokio::time::sleep(Duration::from_millis(20)).await;
    }
    assert!(watched(&pkg), "initial target directory not watched");
    events.clear();

    // 1. Delete the symlink target directory; head installs a temporary watch on `external`.
    let old_parent_ino = fs::metadata(&external).unwrap().ino();
    fs::remove_dir(&pkg).unwrap();
    assert!(events.wait_removed(&link).await, "target removal missed");

    // 2. Delete and recreate `external`.
    fs::remove_dir(&external).unwrap();
    for _ in 0..50 {
        if !watched_ino(old_parent_ino) {
            break;
        }
        tokio::time::sleep(Duration::from_millis(10)).await;
    }
    fs::create_dir(&external).unwrap();

    // 3. Re-register watches on the next watch cycle while `pkg` is still absent.
    let to_missing = std::env::args().any(|arg| arg == "--missing");
    watcher.pause().unwrap();
    if to_missing {
        register(
            (vec![], vec![]),
            (vec![], vec![link_path.clone()]),
            (vec![link_path.clone()], vec![]),
        )
        .await;
    } else {
        register((vec![], vec![]), (vec![], vec![]), (vec![], vec![])).await;
    }

    let parent_watched = watched(&external);
    events.clear();

    // 4. Recreate `external/pkg` and touch the control file.
    fs::create_dir(&pkg).unwrap();
    fs::write(&control, "1").unwrap();
    events.wait_changed(&[&link, &control]).await;

    println!(
        "parent_watched={parent_watched} recreated={} control={}",
        events.has_changed(&link),
        events.has_changed(&control)
    );
    watcher.close().await.unwrap();
}
