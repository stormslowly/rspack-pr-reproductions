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

    let path = InternedPath::from(args[1].clone());
    let watcher = FsWatcher::new(
        FsWatcherOptions {
            follow_symlinks: true,
            aggregate_timeout: Some(50),
            ..Default::default()
        },
        if args[4] == "ignored" {
            FsWatcherIgnored::Path(format!("{}/virtual.js", args[3]))
        } else {
            FsWatcherIgnored::None
        },
    );
    let mut start = SystemTime::now();
    for line in io::stdin().lock().lines() {
        let cmd = line.unwrap();
        match cmd.as_str() {
            "begin" => start = SystemTime::now(),
            "watch" | "attach" | "unwatch" => {
                let other = InternedPath::from(args[3].clone());
                let one = match cmd.as_str() {
                    "watch" => vec![path.clone()],
                    "attach" => vec![other.clone()],
                    _ => vec![],
                };
                let removed = if cmd == "unwatch" {
                    vec![path.clone(), other]
                } else {
                    vec![]
                };
                watcher
                    .watch(
                        (empty(), empty()),
                        (one.into_iter(), removed.into_iter()),
                        (empty(), empty()),
                        start,
                        Box::new(Log),
                        Box::new(Log),
                    )
                    .await;
                if cmd == "unwatch" {
                    assert_eq!(watcher.index_sizes(), (0, 0));
                }
            }
            "snapshot" => {
                for (p, entry) in watcher.collect_time_info_entries().1 {
                    println!("snapshot {p} {entry:?}");
                }
            }
            "inject" => {
                watcher.trigger_event(&InternedPath::from(args[2].clone()), FsEventKind::Change)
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
