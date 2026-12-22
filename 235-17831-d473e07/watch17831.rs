use rspack_paths::InternedPath;
use rspack_util::fx_hash::FxHashSet;
use rspack_watcher::{
    EventAggregateHandler, EventHandler, FsWatcher, FsWatcherIgnored, FsWatcherOptions,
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
    use std::sync::{
        Arc,
        atomic::{AtomicBool, Ordering},
    };
    let disabled = Arc::new(AtomicBool::new(false));
    let ignored = disabled.clone();
    let watcher = FsWatcher::new(
        FsWatcherOptions {
            follow_symlinks: true,
            aggregate_timeout: Some(50),
            ..Default::default()
        },
        FsWatcherIgnored::Function(Arc::new(move |candidate| {
            let skip = ignored.load(Ordering::SeqCst) && candidate.ends_with("/ctx/link.js");
            Box::pin(async move { skip })
        })),
    );
    for line in io::stdin().lock().lines() {
        let cmd = line.unwrap();
        match cmd.as_str() {
            "watch" | "refresh" | "unwatch" => {
                let delta = (
                    (cmd == "watch").then(|| path.clone()).into_iter(),
                    (cmd == "unwatch").then(|| path.clone()).into_iter(),
                );
                watcher
                    .watch(
                        delta,
                        (empty(), empty()),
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
            "disable" => disabled.store(true, Ordering::SeqCst),
            "enable" => disabled.store(false, Ordering::SeqCst),
            "close" => {
                watcher.close().await.unwrap();
                break;
            }
            _ => unreachable!(),
        }
        println!("done");
    }
}
