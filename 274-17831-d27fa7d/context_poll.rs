use std::{env, fs, iter::empty, time::{Duration, SystemTime}};
use rspack_paths::InternedPath;
use rspack_util::fx_hash::FxHashSet;
use rspack_watcher::{
    EventAggregateHandler, EventHandler, FsWatcher, FsWatcherIgnored, FsWatcherOptions,
};
use tokio::time::sleep;

struct Log;
impl EventHandler for Log {
    fn on_change(&self, path: String) -> rspack_error::Result<()> {
        println!("change {path}");
        Ok(())
    }
    fn on_delete(&self, path: String) -> rspack_error::Result<()> {
        println!("remove {path}");
        Ok(())
    }
}
impl EventAggregateHandler for Log {
    fn on_event_handle(&self, changed: FxHashSet<String>, removed: FxHashSet<String>) {
        for path in changed {
            println!("changed {path}");
        }
        assert!(removed.is_empty());
    }
    fn on_error(&self, error: rspack_error::Error) {
        panic!("{error:?}");
    }
}

#[tokio::main(worker_threads = 2)]
async fn main() {
    let dir = InternedPath::from(format!("{}/src", env::current_dir().unwrap().display()));
    let watcher = FsWatcher::new(
        FsWatcherOptions {
            follow_symlinks: true,
            poll_interval: Some(250),
            aggregate_timeout: Some(40),
        },
        FsWatcherIgnored::None,
    );
    let update = |add: bool| watcher.watch(
        (empty(), empty()),
        (add.then_some(dir.clone()).into_iter(), (!add).then_some(dir.clone()).into_iter()),
        (empty(), empty()),
        SystemTime::now(),
        Box::new(Log),
        Box::new(Log),
    );
    update(true).await;
    sleep(Duration::from_millis(650)).await;
    println!("--- target");
    fs::write("data/target.js", "edited").unwrap();
    sleep(Duration::from_millis(1200)).await;
    println!("--- control");
    fs::write("src/control.js", "edited").unwrap();
    sleep(Duration::from_millis(1100)).await;
    println!("--- stop");
    update(false).await;
    assert_eq!(watcher.index_sizes(), (0, 0));
    watcher.close().await.unwrap();
}
