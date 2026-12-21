use rspack_paths::{AssertUtf8, InternedPath};
use rspack_util::fx_hash::FxHashSet;
use rspack_watcher::{
    EventAggregateHandler, EventHandler, FsWatcher, FsWatcherIgnored, FsWatcherOptions,
};
use std::{
    fs,
    path::Path,
    time::{Duration, SystemTime},
};
use tokio::time::sleep;

#[derive(Clone, Copy)]
struct Log;
fn name(p: &str) -> &str {
    Path::new(p).file_name().unwrap().to_str().unwrap()
}
impl EventAggregateHandler for Log {
    fn on_event_handle(&self, changed: FxHashSet<String>, deleted: FxHashSet<String>) {
        for p in changed {
            println!("changed {}", name(&p));
        }
        for p in deleted {
            println!("deleted {}", name(&p));
        }
    }
    fn on_error(&self, e: rspack_error::Error) {
        println!("error {e}");
    }
}
impl EventHandler for Log {
    fn on_change(&self, p: String) -> rspack_error::Result<()> {
        println!("raw {}", name(&p));
        Ok(())
    }
    fn on_delete(&self, p: String) -> rspack_error::Result<()> {
        println!("remove {}", name(&p));
        Ok(())
    }
    fn on_context_remove(&self, p: String) -> rspack_error::Result<()> {
        println!("context {}", name(&p));
        Ok(())
    }
}

use std::sync::Arc;
use tokio::sync::Notify;
fn old(path: &std::path::Path) {
    fs::File::open(path)
        .unwrap()
        .set_modified(SystemTime::now() - Duration::from_secs(60))
        .unwrap();
}
#[tokio::main(flavor = "current_thread")]
async fn main() {
    let mode = std::env::args().nth(1).unwrap();
    let tmp = tempfile::tempdir().unwrap();
    let root = tmp.path().canonicalize().unwrap().assert_utf8();
    let dir = root.join("src");
    fs::create_dir(&dir).unwrap();
    let gate = dir.join("gate");
    let file = dir.join("child.js");
    let deep = dir.join("nested/deep.js");
    let staged = root.join("staged");
    let marker = if mode == "deep" {
        root.join("ready.js")
    } else {
        dir.join("ready.js")
    };
    for p in [&gate, &staged, &marker] {
        fs::write(p, "0").unwrap();
        old(p.as_std_path());
    }
    if mode == "deep" {
        fs::create_dir(dir.join("nested")).unwrap();
        fs::write(&deep, "0").unwrap();
        old(deep.as_std_path());
        old(dir.join("nested").as_std_path());
        sleep(Duration::from_millis(2200)).await;
    }
    old(dir.as_std_path());
    let entered = Arc::new(Notify::new());
    let release = Arc::new(Notify::new());
    let ignored = if mode != "deep" {
        let pause = mode == "race";
        let entered = entered.clone();
        let release = release.clone();
        FsWatcherIgnored::Function(Arc::new(move |p: String| {
            let entered = entered.clone();
            let release = release.clone();
            Box::pin(async move {
                if p.ends_with("/gate") {
                    if pause {
                        entered.notify_one();
                        release.notified().await;
                    }
                    return true;
                }
                false
            })
        }))
    } else {
        FsWatcherIgnored::None
    };
    let watcher = FsWatcher::new(
        FsWatcherOptions {
            aggregate_timeout: Some(30),
            ..Default::default()
        },
        ignored,
    );
    let missing: Vec<InternedPath> = match mode.as_str() {
        "race" | "late" => vec![file.clone().into()],
        "deep" => vec![dir.clone().into()],
        "ignored" | "quiet" => vec![],
        _ => panic!(),
    };
    let start = SystemTime::now();
    let watch = watcher.watch(
        (std::iter::once(marker.clone().into()), std::iter::empty()),
        (std::iter::empty(), std::iter::empty()),
        (missing.into_iter(), std::iter::empty()),
        start,
        Box::new(Log),
        Box::new(Log),
    );
    if mode == "race" {
        tokio::time::timeout(Duration::from_secs(5), entered.notified())
            .await
            .unwrap();
        println!("trigger");
        fs::rename(&staged, &file).unwrap();
        sleep(Duration::from_millis(450)).await;
        release.notify_one();
    }
    watch.await;
    println!("registered");
    if mode != "race" {
        sleep(Duration::from_millis(200)).await;
        println!("trigger");
        match mode.as_str() {
            "late" => fs::rename(&staged, &file).unwrap(),
            "deep" => fs::write(&deep, "1").unwrap(),
            "ignored" | "quiet" => {
                let since = SystemTime::now();
                sleep(Duration::from_millis(50)).await;
                if mode == "ignored" {
                    fs::write(&gate, "changed").unwrap();
                }
                sleep(Duration::from_millis(300)).await;
                println!("attach");
                watcher
                    .watch(
                        (std::iter::empty(), std::iter::empty()),
                        (std::iter::once(dir.clone().into()), std::iter::empty()),
                        (std::iter::empty(), std::iter::empty()),
                        since,
                        Box::new(Log),
                        Box::new(Log),
                    )
                    .await;
            }
            _ => panic!(),
        }
    }
    sleep(Duration::from_millis(500)).await;
    for (p, t) in watcher.collect_time_info_entries().0 {
        if p == file.as_str() || p == deep.as_str() {
            println!("snapshot {} {t:?}", name(&p));
        }
    }
    if mode == "race" || mode == "late" {
        assert_eq!(fs::read_to_string(&file).unwrap(), "0");
    }
    println!("marker");
    fs::write(marker, "1").unwrap();
    sleep(Duration::from_millis(350)).await;
    println!("pending {:?}", watcher.peek_aggregated());
    watcher.close().await.unwrap();
}
