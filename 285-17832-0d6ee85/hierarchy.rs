use rspack_paths::InternedPath;
use rspack_util::fx_hash::FxHashSet;
use rspack_watcher::{
    EventAggregateHandler, EventHandler, FsWatcher, FsWatcherIgnored, FsWatcherOptions,
};
use std::{
    env, fs,
    iter::empty,
    time::{Duration, SystemTime},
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

#[tokio::main(flavor = "current_thread")]
async fn main() {
    let root = env::current_dir().unwrap();
    let path = |p: &str| InternedPath::from(root.join(p).to_str().unwrap().to_owned());
    let first = path("src/first/");
    let second = path("src/first/second");
    let watcher = FsWatcher::new(
        FsWatcherOptions {
            follow_symlinks: true,
            aggregate_timeout: Some(40),
            poll_interval: None,
        },
        FsWatcherIgnored::None,
    );
    let watch = |add: Option<InternedPath>, remove: Option<InternedPath>| {
        watcher.watch(
            (empty(), empty()),
            (add.into_iter(), remove.into_iter()),
            (empty(), empty()),
            SystemTime::now(),
            Box::new(Log),
            Box::new(Log),
        )
    };
    let report = |stage: &str| {
        let (files, _) = watcher.collect_time_info_entries();
        let mut names: Vec<_> = files
            .into_iter()
            .map(|(name, _)| name)
            .filter(|name| name.ends_with("/m.js"))
            .collect();
        names.sort();
        for name in names {
            println!("{stage} {name}");
        }
    };
    let moving = env::args().nth(1).unwrap() == "move";
    if moving {
        watch(Some(second.clone()), None).await;
        sleep(Duration::from_millis(400)).await;
        report("initial");
    }
    watch(Some(first.clone()), moving.then_some(second)).await;
    sleep(Duration::from_millis(400)).await;
    report("final");
    println!("EDIT");
    fs::write("shared/m.js", "modified").unwrap();
    sleep(Duration::from_millis(500)).await;
    println!("END");
    watch(None, Some(first)).await;
    assert_eq!(
        rspack_watcher::testing::watcher_counts(&watcher),
        (0, (0, 0))
    );
    watcher.close().await.unwrap();
}
