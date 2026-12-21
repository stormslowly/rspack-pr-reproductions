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
    let tmp = tempfile::tempdir().unwrap();
    let root = tmp.path().canonicalize().unwrap().assert_utf8();
    let src = root.join("src");
    let target = src.join("config");

    let file = target.join("leaf");
    let stage = root.join("stage");
    let marker = root.join("ready");
    fs::write(&marker, "0").unwrap();
    old(marker.as_std_path());
    fs::create_dir_all(&target).unwrap();
    fs::create_dir(&stage).unwrap();
    old(target.as_std_path());
    old(stage.as_std_path());
    old(src.as_std_path());
    let files = vec![marker.clone()];
    let mut dirs = vec![src.clone()];
    if mode.starts_with("both") {
        dirs.push(target.clone());
    }
    let watcher = FsWatcher::new(
        FsWatcherOptions {
            aggregate_timeout: Some(140),
            ..Default::default()
        },
        FsWatcherIgnored::None,
    );
    watcher
        .watch(
            (files.into_iter().map(Into::into), std::iter::empty()),
            (dirs.into_iter().map(Into::into), std::iter::empty()),
            (
                mode.starts_with("missing")
                    .then(|| file.clone().into())
                    .into_iter(),
                std::iter::empty(),
            ),
            SystemTime::now(),
            Box::new(Log),
            Box::new(Log),
        )
        .await;
    sleep(Duration::from_millis(450)).await;
    println!("trigger");
    fs::remove_dir(&target).unwrap();
    if mode.contains("slow") {
        sleep(Duration::from_millis(80)).await;
    }
    fs::rename(&stage, &target).unwrap();
    sleep(Duration::from_millis(680)).await;
    let snapshot = || {
        let (fs, ds) = watcher.collect_time_info_entries();
        for p in [&target, &file] {
            let find = |v: &rspack_watcher::TimeInfoEntries| {
                v.iter()
                    .rev()
                    .find(|(path, _)| path == p.as_str())
                    .map(|(_, e)| match e {
                        rspack_watcher::TimeInfoEntry::Null => "-",
                        _ => "+",
                    })
                    .unwrap_or("?")
            };
            println!("snap {} {}{}", name(p.as_str()), find(&fs), find(&ds));
        }
    };
    assert!(target.is_dir());
    snapshot();
    println!("edit");
    fs::write(&file, "edit").unwrap();
    sleep(Duration::from_millis(550)).await;
    println!("marker");
    fs::write(&marker, "1").unwrap();
    sleep(Duration::from_millis(330)).await;
    println!("pending {:?}", watcher.peek_aggregated());
    watcher.close().await.unwrap();
}
