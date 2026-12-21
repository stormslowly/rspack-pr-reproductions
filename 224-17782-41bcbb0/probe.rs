use rspack_paths::AssertUtf8;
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

fn old(path: &std::path::Path) {
    fs::File::open(path)
        .unwrap()
        .set_modified(SystemTime::now() - Duration::from_secs(60))
        .unwrap();
}
#[tokio::main(flavor = "current_thread")]
async fn main() {
    let mode = std::env::args().nth(1).unwrap();
    let from_dir = mode.starts_with("dir");
    let tmp = tempfile::tempdir().unwrap();
    let root = tmp.path().canonicalize().unwrap().assert_utf8();
    let target = root.join("config");
    let marker = root.join("ready.js");
    let stage = root.join("staged");
    fs::write(&marker, "0").unwrap();
    old(marker.as_std_path());
    if from_dir {
        fs::write(&stage, "new").unwrap();
    } else {
        fs::create_dir(&stage).unwrap();
    }
    old(stage.as_std_path());
    let watcher = FsWatcher::new(
        FsWatcherOptions {
            aggregate_timeout: Some(180),
            ..Default::default()
        },
        FsWatcherIgnored::None,
    );
    watcher
        .watch(
            (std::iter::once(marker.clone().into()), std::iter::empty()),
            (std::iter::empty(), std::iter::empty()),
            (std::iter::once(target.clone().into()), std::iter::empty()),
            SystemTime::now(),
            Box::new(Log),
            Box::new(Log),
        )
        .await;
    sleep(Duration::from_millis(400)).await;
    let snapshot = || {
        for (path, e) in watcher.collect_time_info_entries().0 {
            if path == target.as_str() {
                println!("snapshot {e:?}");
            }
        }
    };
    if from_dir {
        fs::create_dir(&target).unwrap();
    } else {
        fs::write(&target, "old").unwrap();
    }
    sleep(Duration::from_millis(500)).await;
    snapshot();
    println!("trigger");
    if from_dir {
        fs::remove_dir(&target).unwrap();
    } else {
        fs::remove_file(&target).unwrap();
    }
    if mode.ends_with("slow") {
        sleep(Duration::from_millis(100)).await;
    }
    fs::rename(&stage, &target).unwrap();
    sleep(Duration::from_millis(750)).await;
    if from_dir {
        assert_eq!(fs::read_to_string(&target).unwrap(), "new");
    } else {
        assert!(target.is_dir());
    }
    snapshot();
    println!("marker");
    fs::write(&marker, "1").unwrap();
    sleep(Duration::from_millis(400)).await;
    println!("pending {:?}", watcher.peek_aggregated());
    watcher.close().await.unwrap();
}
