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
        FsWatcherIgnored::None,
    );
    for line in io::stdin().lock().lines() {
        let cmd = line.unwrap();
        match cmd.as_str() {
            "watch" | "unwatch" => {
                let dirs = vec![path.clone(), InternedPath::from(args[3].clone())];
                let delta = if cmd == "watch" {
                    (dirs, Vec::new())
                } else {
                    (Vec::new(), dirs)
                };
                watcher
                    .watch(
                        (empty(), empty()),
                        (delta.0.into_iter(), delta.1.into_iter()),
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
