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
    let ignored = if mode.starts_with("async") {
        FsWatcherIgnored::Function(Arc::new(|_| Box::pin(async { false })))
    } else {
        FsWatcherIgnored::None
    };
    let files = vec![path("link.js")];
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
    let replace = |target: &str| {
        std::os::unix::fs::symlink(target, "stage").unwrap();
        fs::rename("stage", "link.js").unwrap();
    };
    update(files.clone(), vec![]).await;
    settle().await;
    println!("--- valid");
    fs::write("pkg/a.js", "first").unwrap();
    settle().await;
    println!("--- switch");
    replace("pkg/a.js/");
    settle().await;
    assert_eq!(
        fs::metadata("link.js").unwrap_err().kind(),
        std::io::ErrorKind::NotADirectory
    );
    if mode.ends_with("fresh") {
        update(vec![], files.clone()).await;
        update(files.clone(), vec![]).await;
    } else {
        update(vec![], vec![]).await;
    }
    settle().await;
    println!("--- broken");
    fs::write("pkg/a.js", "second").unwrap();
    settle().await;
    assert_eq!(
        fs::metadata("link.js").unwrap_err().kind(),
        std::io::ErrorKind::NotADirectory
    );
    println!("--- restore");
    replace("pkg/a.js");
    settle().await;
    update(vec![], vec![]).await;
    settle().await;
    println!("--- restored");
    fs::write("pkg/a.js", "third").unwrap();
    settle().await;
    println!("--- stop");
    update(vec![], files).await;
    assert_eq!(watcher.index_sizes(), (0, 0));
    watcher.close().await.unwrap();
}
