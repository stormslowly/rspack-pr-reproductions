use rspack_paths::{AssertUtf8, InternedPath};
use rspack_util::fx_hash::FxHashSet;
use rspack_watcher::{
    EventAggregateHandler, EventHandler, FsWatcher, FsWatcherIgnored, FsWatcherOptions,
    TimeInfoEntry,
};
use std::{
    fs,
    iter::{empty, once},
    os::unix::fs::symlink,
    sync::{
        Arc,
        atomic::{AtomicUsize, Ordering},
    },
    time::{Duration, SystemTime},
};
use tokio::{
    sync::Notify,
    time::{sleep, timeout},
};

struct Log;
impl EventHandler for Log {
    fn on_change(&self, p: String) -> rspack_error::Result<()> {
        if p.ends_with("/entry.js") {
            println!("change file");
        }
        Ok(())
    }
    fn on_delete(&self, p: String) -> rspack_error::Result<()> {
        if p.ends_with("/entry.js") {
            println!("delete file");
        }
        Ok(())
    }
}
impl EventAggregateHandler for Log {
    fn on_event_handle(&self, changed: FxHashSet<String>, deleted: FxHashSet<String>) {
        for p in changed {
            if p.ends_with("/ctx") {
                println!("aggregate context");
            }
            if p.ends_with("/entry.js") {
                println!("aggregate changed file");
            }
        }
        for p in deleted {
            if p.ends_with("/entry.js") {
                println!("aggregate deleted file");
            }
        }
    }
    fn on_error(&self, err: rspack_error::Error) {
        eprintln!("{err}");
        std::process::exit(1);
    }
}

#[tokio::main(flavor = "current_thread")]
async fn main() {
    let temp = tempfile::tempdir().unwrap();
    let root = temp.path().canonicalize().unwrap().assert_utf8();
    let ctx = root.join("ctx");
    let child = ctx.join("child");
    let file = child.join("entry.js");
    let target = root.join("empty");
    fs::create_dir_all(&child).unwrap();
    fs::create_dir(&target).unwrap();
    fs::write(&file, "export default 1").unwrap();
    fs::write(child.join("marker"), "").unwrap();
    let ctx_id = InternedPath::from(ctx.as_path());
    let file_id = InternedPath::from(file.as_path());
    let entered = Arc::new(Notify::new());
    let resume = Arc::new(Notify::new());
    let polls = Arc::new(AtomicUsize::new(0));
    let ignored = FsWatcherIgnored::Function(Arc::new({
        let entered = entered.clone();
        let resume = resume.clone();
        let polls = polls.clone();
        let target = target.clone();
        move |p| {
            let entered = entered.clone();
            let resume = resume.clone();
            if p == target.as_str() {
                polls.fetch_add(1, Ordering::SeqCst);
            }
            Box::pin(async move {
                if p.ends_with("/marker") {
                    entered.notify_one();
                    resume.notified().await;
                }
                false
            })
        }
    }));
    let watcher = FsWatcher::new(
        FsWatcherOptions {
            follow_symlinks: true,
            poll_interval: Some(500),
            aggregate_timeout: Some(40),
        },
        ignored,
    );
    // Hold the file scan until the parent has also subscribed to its directory.
    let registered = watcher.watch(
        (once(file_id.clone()), empty()),
        (once(ctx_id.clone()), empty()),
        (empty(), empty()),
        SystemTime::now(),
        Box::new(Log),
        Box::new(Log),
    );
    timeout(Duration::from_secs(5), entered.notified())
        .await
        .unwrap();
    timeout(Duration::from_secs(5), async {
        while !watcher
            .collect_time_info_entries()
            .1
            .iter()
            .any(|(p, _)| p == child.as_str())
        {
            sleep(Duration::from_millis(5)).await;
        }
    })
    .await
    .unwrap();
    fs::rename(&child, root.join("old")).unwrap();
    symlink(&target, &child).unwrap();
    assert!(!file.exists());
    assert_eq!(polls.load(Ordering::SeqCst), 0);
    println!("swapped");
    resume.notify_one();
    timeout(Duration::from_secs(5), registered).await.unwrap();
    timeout(Duration::from_secs(5), async {
        while polls.load(Ordering::SeqCst) < 4 {
            sleep(Duration::from_millis(20)).await;
        }
    })
    .await
    .unwrap();
    sleep(Duration::from_millis(120)).await;
    let (files, dirs) = watcher.collect_time_info_entries();
    assert!(
        files
            .iter()
            .any(|(p, v)| p == file.as_str() && matches!(v, TimeInfoEntry::Null))
    );
    assert!(!dirs.iter().any(|(p, _)| p == child.as_str()));
    println!("file null");
    watcher
        .watch(
            (empty(), once(file_id)),
            (empty(), once(ctx_id)),
            (empty(), empty()),
            SystemTime::now(),
            Box::new(Log),
            Box::new(Log),
        )
        .await;
    assert_eq!(watcher.index_sizes(), (0, 0));
    watcher.close().await.unwrap();
}
