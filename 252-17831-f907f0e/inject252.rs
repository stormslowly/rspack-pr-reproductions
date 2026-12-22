use rspack_paths::InternedPath;
use rspack_util::fx_hash::FxHashSet;
use rspack_watcher::{
    EventAggregateHandler, EventHandler, FsEventKind, FsWatcher, FsWatcherIgnored, FsWatcherOptions,
};
use std::{
    env,
    iter::empty,
    time::{Duration, SystemTime},
};

struct Log;
impl EventAggregateHandler for Log {
    fn on_event_handle(&self, changed: FxHashSet<String>, removed: FxHashSet<String>) {
        for path in changed {
            println!("changed {path}");
        }
        for path in removed {
            println!("removed {path}");
        }
    }
    fn on_error(&self, error: rspack_error::Error) {
        println!("error {error:?}");
    }
}
impl EventHandler for Log {
    fn on_change(&self, path: String) -> rspack_error::Result<()> {
        println!("change {path}");
        Ok(())
    }
    fn on_delete(&self, path: String) -> rspack_error::Result<()> {
        println!("remove {path}");
        Ok(())
    }
    fn on_context_remove(&self, path: String) -> rspack_error::Result<()> {
        println!("context-remove {path}");
        Ok(())
    }
}

#[tokio::main(worker_threads = 2)]
async fn main() {
    let path = |name: &str| {
        InternedPath::from(format!(
            "{}/{}",
            env::current_dir().unwrap().display(),
            name
        ))
    };
    let watcher = FsWatcher::new(
        FsWatcherOptions {
            follow_symlinks: true,
            aggregate_timeout: Some(50),
            ..Default::default()
        },
        FsWatcherIgnored::None,
    );
    let marker = path("markers/flush");
    let files = Vec::<InternedPath>::new();
    let dirs = Vec::<InternedPath>::new();
    let item = path("src/link.js");
    watcher
        .watch(
            (files.clone().into_iter(), empty()),
            (dirs.clone().into_iter(), empty()),
            (
                [marker.clone(), path("pkg/generated.js")].into_iter(),
                empty(),
            ),
            SystemTime::now(),
            Box::new(Log),
            Box::new(Log),
        )
        .await;
    tokio::time::sleep(Duration::from_millis(350)).await;
    println!("--- inject");
    watcher.trigger_event(&item, FsEventKind::Change);
    watcher.trigger_event(&marker, FsEventKind::Change);
    tokio::time::sleep(Duration::from_millis(500)).await;
    println!("--- control");
    std::fs::write("pkg/generated.js", "control").unwrap();
    tokio::time::sleep(Duration::from_millis(400)).await;
    watcher
        .watch(
            (empty(), files.into_iter()),
            (empty(), dirs.into_iter()),
            (empty(), [marker, path("pkg/generated.js")].into_iter()),
            SystemTime::now(),
            Box::new(Log),
            Box::new(Log),
        )
        .await;
    assert_eq!(watcher.index_sizes(), (0, 0));
    watcher.close().await.unwrap();
}
