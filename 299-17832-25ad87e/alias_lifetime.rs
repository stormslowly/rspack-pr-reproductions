use rspack_paths::{AssertUtf8, InternedPath, Utf8Path};
use rspack_util::fx_hash::FxHashSet;
use rspack_watcher::{
    EventAggregateHandler, EventHandler, FsWatcher, FsWatcherIgnored, FsWatcherOptions,
    testing::watcher_counts,
};
use std::{
    fs,
    os::unix::fs::symlink,
    sync::{Arc, Mutex},
    time::{Duration, SystemTime},
};

#[derive(Clone, Default)]
struct Log(Arc<Mutex<Vec<String>>>);

impl EventAggregateHandler for Log {
    fn on_event_handle(&self, changed: FxHashSet<String>, deleted: FxHashSet<String>) {
        assert!(deleted.is_empty());
        self.0.lock().unwrap().extend(changed);
    }
}

impl EventHandler for Log {
    fn on_change(&self, path: String) -> rspack_error::Result<()> {
        self.0.lock().unwrap().push(path);
        Ok(())
    }
}

async fn delta(w: &FsWatcher, log: &Log, add: Vec<InternedPath>, remove: Vec<InternedPath>) {
    let empty = || {
        (
            std::iter::empty::<InternedPath>(),
            std::iter::empty::<InternedPath>(),
        )
    };
    w.watch(
        empty(),
        (add.into_iter(), remove.into_iter()),
        empty(),
        SystemTime::now(),
        Box::new(log.clone()),
        Box::new(log.clone()),
    )
    .await;
}

async fn edit(log: &Log, path: &Utf8Path, logical: &Utf8Path, ctx: &Utf8Path) -> String {
    log.0.lock().unwrap().clear();
    fs::write(path, "edited").unwrap();
    tokio::time::sleep(Duration::from_millis(400)).await;
    let events = log.0.lock().unwrap();
    format!(
        "{}/{}",
        events.contains(&logical.to_string()),
        events.contains(&ctx.to_string())
    )
}

#[tokio::main(flavor = "current_thread")]
async fn main() {
    let tmp = tempfile::tempdir().unwrap();
    let root = tmp.path().canonicalize().unwrap().assert_utf8();
    let ctx = root.join("ctx");
    let shared = root.join("shared");
    fs::create_dir(&ctx).unwrap();
    fs::create_dir(&shared).unwrap();
    fs::write(shared.join("old.js"), "old").unwrap();

    // Choose names by enumeration order so the explicit child is processed first.
    let mut child = ctx.join("b");
    let mut link = ctx.join("a");
    fs::create_dir(&child).unwrap();
    symlink(&shared, &link).unwrap();
    let first = || {
        fs::read_dir(&ctx)
            .unwrap()
            .next()
            .unwrap()
            .unwrap()
            .path()
            .assert_utf8()
    };
    if first() != child {
        fs::remove_file(&link).unwrap();
        fs::remove_dir(&child).unwrap();
        std::mem::swap(&mut child, &mut link);
        fs::create_dir(&child).unwrap();
        symlink(&shared, &link).unwrap();
    }
    assert_eq!(first(), child, "fixture requires child before link");
    let w = FsWatcher::new(
        FsWatcherOptions {
            follow_symlinks: true,
            aggregate_timeout: Some(30),
            ..Default::default()
        },
        FsWatcherIgnored::None,
    );
    let log = Log::default();
    let mut dirs = vec![InternedPath::from(&ctx)];
    if std::env::args().nth(1).unwrap() == "both" {
        dirs.push(InternedPath::from(&child));
    }
    delta(&w, &log, dirs.clone(), vec![]).await;
    tokio::time::sleep(Duration::from_millis(350)).await;
    assert!(
        w.collect_time_info_entries()
            .1
            .iter()
            .any(|e| e.0 == child.as_str())
    );
    delta(&w, &log, vec![], dirs).await;
    let (remaining, (_, logical)) = watcher_counts(&w);
    assert_eq!(logical, 0);
    assert_eq!(remaining, w.collect_time_info_entries().1.len());

    fs::remove_file(&link).unwrap();
    fs::create_dir(&link).unwrap();
    let new = link.join("new.js");
    let old = link.join("old.js");
    fs::write(&new, "new").unwrap();
    delta(&w, &log, vec![InternedPath::from(&ctx)], vec![]).await;
    tokio::time::sleep(Duration::from_millis(350)).await;
    let files = w.collect_time_info_entries().0;
    let has = |p: &Utf8Path| files.iter().any(|e| e.0 == p.as_str());
    let edit_new = edit(&log, &new, &new, &ctx).await;
    let former = edit(&log, &shared.join("old.js"), &old, &ctx).await;
    println!(
        "remaining={remaining} old={} new={} edit={edit_new} former={former}",
        has(&old),
        has(&new)
    );
    w.close().await.unwrap();
}
