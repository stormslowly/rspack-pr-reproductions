use rspack_paths::InternedPath;
use rspack_util::fx_hash::FxHashSet;
use rspack_watcher::{
    EventAggregateHandler, EventHandler, FsEventKind, FsWatcher, FsWatcherIgnored, FsWatcherOptions,
};
use std::{
    env,
    io::{self, BufRead},
    iter::empty,
    time::SystemTime,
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
        panic!("{error:?}");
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
    let args: Vec<_> = env::args().collect();
    let file = args[1] == "file";
    let path = InternedPath::from(args[2].clone());
    let watcher = FsWatcher::new(
        FsWatcherOptions {
            follow_symlinks: true,
            aggregate_timeout: Some(50),
            ..Default::default()
        },
        if args[5] == "ignored" {
            FsWatcherIgnored::Path(format!("{}/virtual.js", args[4]))
        } else {
            FsWatcherIgnored::None
        },
    );
    for line in io::stdin().lock().lines() {
        let cmd = line.unwrap();
        match cmd.as_str() {
            "watch" | "refresh" | "unwatch" => {
                let delta = |is_file| {
                    let extra = (!is_file && !file && args[5] == "shared")
                        .then(|| InternedPath::from(args[4].clone()));
                    let item = (file == is_file).then(|| path.clone());
                    (
                        item.clone()
                            .filter(|_| cmd == "watch")
                            .into_iter()
                            .chain(extra.clone().filter(|_| cmd == "watch")),
                        item.filter(|_| cmd == "unwatch")
                            .into_iter()
                            .chain(extra.filter(|_| cmd == "unwatch")),
                    )
                };
                watcher
                    .watch(
                        delta(true),
                        delta(false),
                        (empty(), empty()),
                        SystemTime::now(),
                        Box::new(Log),
                        Box::new(Log),
                    )
                    .await;
                if cmd == "unwatch" {
                    assert_eq!(watcher.index_sizes(), (0, 0));
                }
            }
            "snapshot" => {
                for (p, entry) in watcher.collect_time_info_entries().0 {
                    println!("snapshot {p} {entry:?}");
                }
            }
            "inject" => {
                watcher.trigger_event(&InternedPath::from(args[3].clone()), FsEventKind::Change)
            }
            "close" => {
                watcher.close().await.unwrap();
                break;
            }
            _ => unreachable!(),
        }
        println!("done");
    }
}
