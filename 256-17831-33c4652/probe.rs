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
    use tokio::sync::Notify;
    let entered = Arc::new(Notify::new());
    let release = Arc::new(Notify::new());
    let ready = entered.clone();
    let resume = release.clone();
    let ignored = FsWatcherIgnored::Function(Arc::new(move |p| {
        let ready = ready.clone();
        let resume = resume.clone();
        Box::pin(async move {
            if p.ends_with("/control.js") {
                ready.notify_one();
                resume.notified().await;
            }
            false
        })
    }));
    let files = vec![path("control.js"), path("current/item.js")];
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
    let switch = || fs::rename("staged", "current").unwrap();
    if mode == "before" {
        switch();
    }
    let registered = update(files.clone(), vec![]);
    entered.notified().await;
    if mode == "during" {
        switch();
    }
    release.notify_one();
    registered.await;
    settle().await;
    assert_eq!(
        fs::canonicalize("current/item.js").unwrap(),
        fs::canonicalize("B/item.js").unwrap()
    );
    println!("--- new");
    fs::write("B/item.js", "edit B").unwrap();
    settle().await;
    println!("--- old");
    fs::write("A/item.js", "edit A").unwrap();
    settle().await;
    println!("--- refresh");
    update(vec![], vec![]).await;
    settle().await;
    println!("--- recovery");
    fs::write("B/item.js", "second edit B").unwrap();
    settle().await;
    println!("--- stop");
    update(vec![], files).await;
    assert_eq!(watcher.index_sizes(), (0, 0));
    watcher.close().await.unwrap();
}
