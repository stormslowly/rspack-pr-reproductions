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
    let config = src.join("config");
    let leaf = config.join("leaf.js");
    let stage = root.join("stage");
    fs::create_dir(&src).unwrap();
    if mode.contains("replace") {
        fs::create_dir(&config).unwrap();
        old(config.as_std_path());
    }
    fs::create_dir(&stage).unwrap();
    fs::write(stage.join("leaf.js"), "initial").unwrap();
    old(stage.join("leaf.js").as_std_path());
    old(stage.as_std_path());
    old(src.as_std_path());
    let watcher = FsWatcher::new(
        FsWatcherOptions {
            aggregate_timeout: Some(140),
            ..Default::default()
        },
        FsWatcherIgnored::None,
    );
    watcher
        .watch(
            (std::iter::empty(), std::iter::empty()),
            (std::iter::once(src.clone().into()), std::iter::empty()),
            (std::iter::empty(), std::iter::empty()),
            SystemTime::now(),
            Box::new(Log),
            Box::new(Log),
        )
        .await;
    sleep(Duration::from_millis(420)).await;
    println!("trigger");
    if mode.contains("recent") {
        fs::write(stage.join("leaf.js"), "recent").unwrap();
    }
    if mode.contains("replace") {
        fs::remove_dir(&config).unwrap();
    }
    fs::rename(&stage, &config).unwrap();
    sleep(Duration::from_millis(650)).await;
    println!(
        "snapshot {:?}",
        watcher
            .collect_time_info_entries()
            .0
            .iter()
            .find(|(p, _)| p == leaf.as_str())
            .map(|(_, e)| e)
    );
    println!("edit");
    fs::write(&leaf, "updated").unwrap();
    sleep(Duration::from_millis(480)).await;
    println!("pending {:?}", watcher.peek_aggregated());
    watcher.close().await.unwrap();
}
