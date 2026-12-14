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
struct Changes(Arc<Mutex<FxHashSet<String>>>);

impl EventAggregateHandler for Changes {
    fn on_event_handle(&self, changed: FxHashSet<String>, _: FxHashSet<String>) {
        self.0.lock().unwrap().extend(changed);
    }
    fn on_error(&self, err: rspack_error::Error) {
        panic!("watch failed: {err}");
    }
}

impl EventHandler for Changes {}

impl Changes {
    fn contains(&self, path: &Path) -> bool {
        self.0.lock().unwrap().contains(path.to_str().unwrap())
    }
    fn clear(&self) {
        self.0.lock().unwrap().clear();
    }
    async fn wait(&self, paths: &[&Path]) {
        for _ in 0..100 {
            if paths.iter().all(|path| self.contains(path)) {
                break;
            }
            tokio::time::sleep(Duration::from_millis(20)).await;
        }
        tokio::time::sleep(Duration::from_millis(150)).await;
    }
}

fn watched(dir: &Path) -> bool {
    let needle = format!("ino:{:x}", fs::metadata(dir).unwrap().ino());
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

#[tokio::main(flavor = "current_thread")]
async fn main() {
    let temp = tempfile::tempdir().unwrap();
    let app = temp.path().join("app");
    let ext = temp.path().join("ext");
    let pkg = ext.join("pkg");
    let target = pkg.join("real.js");
    let link = app.join("entry.js");
    let control = app.join("control.js");
    fs::create_dir(&app).unwrap();
    fs::create_dir(&ext).unwrap();
    fs::write(&control, "0").unwrap();
    symlink(&target, &link).unwrap();
    let watcher = FsWatcher::new(
        FsWatcherOptions {
            follow_symlinks: true,
            aggregate_timeout: Some(40),
            ..Default::default()
        },
        Default::default(),
    );
    let changes = Changes::default();
    let link_path = InternedPath::from(link.clone().assert_utf8());
    let control_path = InternedPath::from(control.clone().assert_utf8());
    let register =
        |files: Vec<InternedPath>, added: Vec<InternedPath>, removed: Vec<InternedPath>| {
            watcher.watch(
                (files.into_iter(), std::iter::empty()),
                (std::iter::empty(), std::iter::empty()),
                (added.into_iter(), removed.into_iter()),
                SystemTime::now(),
                Box::new(changes.clone()),
                Box::new(changes.clone()),
            )
        };
    let missing = std::env::args().any(|arg| arg == "--missing");
    if missing {
        register(vec![control_path], vec![link_path.clone()], vec![]).await;
    } else {
        register(vec![link_path.clone(), control_path], vec![], vec![]).await;
    }
    tokio::time::sleep(Duration::from_millis(250)).await;
    changes.clear();
    fs::create_dir(&pkg).unwrap();
    tokio::time::sleep(Duration::from_millis(250)).await;
    fs::write(&target, "1").unwrap();
    changes.wait(&[&link]).await;
    assert!(changes.contains(&link), "first target creation missed");
    let before = watched(&pkg);
    watcher.pause().unwrap();
    if missing {
        register(vec![link_path.clone()], vec![], vec![link_path]).await;
    } else {
        register(vec![], vec![], vec![]).await;
    }
    let after = watched(&pkg);
    changes.clear();
    fs::write(&target, "2").unwrap();
    fs::write(&control, "2").unwrap();
    changes.wait(&[&link, &control]).await;
    println!(
        "before={before} after={after} edit={} control={}",
        changes.contains(&link),
        changes.contains(&control)
    );
    watcher.close().await.unwrap();
}
