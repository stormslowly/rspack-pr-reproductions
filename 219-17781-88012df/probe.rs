use rspack_paths::InternedPath;
use rspack_util::fx_hash::FxHashSet;
use rspack_watcher::{
    EventAggregateHandler, EventHandler, FsWatcher, FsWatcherIgnored, FsWatcherOptions,
};
use std::{
    fs,
    sync::{Arc, Mutex},
    time::{Duration, SystemTime},
};
use tokio::{
    sync::Semaphore,
    time::{sleep, timeout},
};

#[derive(Clone)]
struct Log(&'static str, Arc<Mutex<Vec<String>>>);
impl Log {
    fn push(&self, kind: &str, path: &str) {
        let name = path.rsplit('/').next().unwrap();
        self.1
            .lock()
            .unwrap()
            .push(format!("{}:{kind}:{name}", self.0));
    }
}
impl EventHandler for Log {
    fn on_change(&self, path: String) -> rspack_error::Result<()> {
        self.push("raw", &path);
        Ok(())
    }
    fn on_delete(&self, path: String) -> rspack_error::Result<()> {
        self.push("remove", &path);
        Ok(())
    }
}
impl EventAggregateHandler for Log {
    fn on_event_handle(&self, changes: FxHashSet<String>, removed: FxHashSet<String>) {
        for path in changes {
            self.push("changed", &path);
        }
        for path in removed {
            self.push("deleted", &path);
        }
    }
    fn on_error(&self, err: rspack_error::Error) {
        panic!("{err:?}")
    }
}
#[tokio::main(flavor = "current_thread")]
async fn main() {
    for deletion in [false, true] {
        let temp = tempfile::tempdir().unwrap();
        let root = temp.path();
        let path = |s: &str| InternedPath::from(root.join(s).to_str().unwrap());
        fs::write(root.join("old.js"), "1").unwrap();
        fs::create_dir(root.join("out")).unwrap();
        fs::write(root.join("out/gate.js"), "2").unwrap();
        let entered = Arc::new(Semaphore::new(0));
        let release = Arc::new(Semaphore::new(0));
        let ignored = FsWatcherIgnored::Function(Arc::new({
            let entered = entered.clone();
            let release = release.clone();
            move |p| {
                let entered = entered.clone();
                let release = release.clone();
                Box::pin(async move {
                    if p.ends_with("/gate.js") {
                        entered.add_permits(1);
                        let _permit = release.acquire().await.unwrap();
                    }
                    false
                })
            }
        }));
        let watcher = FsWatcher::new(
            FsWatcherOptions {
                aggregate_timeout: Some(30),
                ..Default::default()
            },
            ignored,
        );
        let logs = Arc::new(Mutex::new(Vec::new()));
        let first = Log("first", logs.clone());
        let second = Log("second", logs.clone());
        let none = || (std::iter::empty(), std::iter::empty());
        for name in ["old.js", "out/gate.js", "out"] {
            fs::File::open(root.join(name))
                .unwrap()
                .set_modified(SystemTime::now() - Duration::from_secs(60))
                .unwrap();
        }
        let start = SystemTime::now();
        watcher
            .watch(
                (std::iter::once(path("old.js")), std::iter::empty()),
                none(),
                none(),
                start,
                Box::new(first.clone()),
                Box::new(first),
            )
            .await;
        watcher.pause().unwrap();
        let mut update = if deletion {
            watcher.watch(
                none(),
                (std::iter::once(path("out")), std::iter::empty()),
                none(),
                start,
                Box::new(second.clone()),
                Box::new(second),
            )
        } else {
            watcher.watch(
                (
                    std::iter::once(path("out/gate.js")),
                    std::iter::once(path("old.js")),
                ),
                none(),
                none(),
                start,
                Box::new(second.clone()),
                Box::new(second),
            )
        };
        timeout(Duration::from_secs(3), entered.acquire())
            .await
            .unwrap()
            .unwrap()
            .forget();
        if deletion {
            fs::remove_dir_all(root.join("out")).unwrap();
        } else {
            fs::write(root.join("old.js"), "123").unwrap();
        }
        sleep(Duration::from_millis(300)).await;
        let before = logs.lock().unwrap().clone();
        release.add_permits(1);
        let ready = timeout(Duration::from_secs(2), &mut update).await.is_ok();
        sleep(Duration::from_millis(150)).await;
        let (files, dirs) = watcher.collect_time_info_entries();
        if deletion {
            assert!(dirs.iter().any(
                |(p, e)| p == path("out").as_str() && *e == rspack_watcher::TimeInfoEntry::Null
            ));
        } else {
            assert!(!files.iter().any(|(p, _)| p == path("old.js").as_str()));
            assert!(files.iter().any(|(p, _)| p == path("out/gate.js").as_str()));
        }
        watcher.close().await.unwrap();
        if !ready {
            timeout(Duration::from_secs(1), update).await.unwrap();
        }
        println!(
            "deletion={deletion} before={before:?} ready={ready} after={:?}",
            logs.lock().unwrap()
        );
    }
}
