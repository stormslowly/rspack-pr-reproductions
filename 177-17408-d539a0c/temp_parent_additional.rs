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
    let ctx = app.join("ctx");
    let external = root.join("external");
    let pkg = external.join("pkg");
    let dir_link = app.join("link");
    let control = app.join("control.js");

    fs::create_dir_all(&ctx).unwrap();
    fs::create_dir_all(&pkg).unwrap();
    fs::write(&control, "0").unwrap();
    symlink(&pkg, &dir_link).unwrap();

    let watcher = FsWatcher::new(
        FsWatcherOptions {
            follow_symlinks: true,
            aggregate_timeout: Some(40),
            ..Default::default()
        },
        Default::default(),
    );
    let events = Events::default();

    watcher
        .watch(
            (
                std::iter::once(InternedPath::from(control.clone().assert_utf8())),
                std::iter::empty(),
            ),
            (
                vec![
                    InternedPath::from(dir_link.clone().assert_utf8()),
                    InternedPath::from(ctx.clone().assert_utf8()),
                ]
                .into_iter(),
                std::iter::empty(),
            ),
            (std::iter::empty(), std::iter::empty()),
            SystemTime::now() + Duration::from_secs(60),
            Box::new(events.clone()),
            Box::new(events.clone()),
        )
        .await;

    for _ in 0..100 {
        if watched(&pkg) && watched(&ctx) {
            break;
        }
        tokio::time::sleep(Duration::from_millis(20)).await;
    }
    assert!(watched(&pkg) && watched(&ctx));
    events.clear();

    // 1. Delete `external/pkg` -> head caches `external` as `WatchState::TemporaryParent`.
    let old_parent_ino = fs::metadata(&external).unwrap().ino();
    fs::remove_dir(&pkg).unwrap();
    assert!(events.wait_removed(&dir_link).await, "pkg removal missed");

    // 2. Replace `external` so its old inotify descriptor is removed by the kernel.
    fs::remove_dir(&external).unwrap();
    for _ in 0..50 {
        if !watched_ino(old_parent_ino) {
            break;
        }
        tokio::time::sleep(Duration::from_millis(10)).await;
    }
    fs::create_dir(&external).unwrap();

    // 3. Create a context file symlink in `app/ctx` pointing into the recreated `external`.
    events.clear();
    let real_file = external.join("real.js");
    let file_link = ctx.join("file_link.js");
    fs::write(&real_file, "1").unwrap();
    symlink(&real_file, &file_link).unwrap();
    events.wait_changed(&[&ctx]).await;
    assert!(events.has_changed(&ctx), "context file link creation missed");

    let parent_watched = watched(&external);
    events.clear();

    // 4. Edit `external/real.js` and `control.js`.
    fs::write(&real_file, "2").unwrap();
    fs::write(&control, "2").unwrap();
    events.wait_changed(&[&ctx, &control]).await;

    println!(
        "parent_watched={parent_watched} edit={} control={}",
        events.has_changed(&ctx),
        events.has_changed(&control)
    );
    watcher.close().await.unwrap();
}
