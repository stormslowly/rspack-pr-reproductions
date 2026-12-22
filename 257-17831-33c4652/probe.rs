use rspack_paths::InternedPath;
use rspack_util::fx_hash::FxHashSet;
use rspack_watcher::{
    EventAggregateHandler, EventHandler, FsWatcher, FsWatcherIgnored, FsWatcherOptions,
};
use std::{
    env, fs,
    iter::empty,
    sync::Arc,
    time::{Duration, SystemTime},
};
use tokio::time::sleep;

struct Log;
impl EventAggregateHandler for Log {
    fn on_event_handle(&self, changed: FxHashSet<String>, removed: FxHashSet<String>) {
        for p in changed {
            println!("changed {p}");
        }
        for p in removed {
            println!("removed {p}");
        }
    }
    fn on_error(&self, err: rspack_error::Error) {
        println!("error {err:?}");
    }
}
impl EventHandler for Log {
    fn on_change(&self, p: String) -> rspack_error::Result<()> {
        println!("change {p}");
        Ok(())
    }
    fn on_delete(&self, p: String) -> rspack_error::Result<()> {
        println!("remove {p}");
        Ok(())
    }
}

#[tokio::main(worker_threads = 2)]
async fn main() {
    let path =
        |s: &str| InternedPath::from(format!("{}/{}", env::current_dir().unwrap().display(), s));
    let mode = env::args().nth(1).unwrap();
    let skipped = path("excluded/skipped");
    let ignored = if mode == "path" {
        FsWatcherIgnored::Path(skipped.to_string())
    } else {
        FsWatcherIgnored::Function(Arc::new(|p| {
            Box::pin(async move { p.ends_with("/skipped") })
        }))
    };
    let files = vec![path("src/a.js"), skipped];
    let watcher = FsWatcher::new(
        FsWatcherOptions {
            follow_symlinks: true,
            aggregate_timeout: Some(50),
            ..Default::default()
        },
        ignored,
    );
    let update = |add: Vec<InternedPath>, remove: Vec<InternedPath>| {
        watcher.watch(
            (add.into_iter(), remove.into_iter()),
            (empty(), empty()),
            (empty(), empty()),
            SystemTime::now(),
            Box::new(Log),
            Box::new(Log),
        )
    };
    let settle = || sleep(Duration::from_millis(350));
    update(files.clone(), vec![]).await;
    settle().await;
    println!("--- edit");
    fs::write("src/a.js", "after").unwrap();
    settle().await;
    println!("--- stop");
    update(vec![], files).await;
    assert_eq!(watcher.index_sizes(), (0, 0));
    watcher.close().await.unwrap();
}
