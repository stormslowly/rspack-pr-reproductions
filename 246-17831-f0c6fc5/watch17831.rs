use rspack_paths::InternedPath;
use rspack_util::fx_hash::FxHashSet;
use rspack_watcher::{
    EventAggregateHandler, EventHandler, FsWatcher, FsWatcherIgnored, FsWatcherOptions,
};
use std::{
    io::{self, BufRead},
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
    let mut start = SystemTime::now();
    use std::sync::{
        Arc,
        atomic::{AtomicUsize, Ordering},
    };
    let armed = Arc::new(AtomicUsize::new(0));
    let ignored = armed.clone();
    let watcher = FsWatcher::new(
        FsWatcherOptions {
            follow_symlinks: true,
            aggregate_timeout: Some(50),
            ..Default::default()
        },
        FsWatcherIgnored::Function(Arc::new(move |p| {
            let ignored = ignored.clone();
            Box::pin(async move {
                if (p.ends_with("/A")
                    || p.ends_with("/B")
                    || p.ends_with("/A/a.js")
                    || p.ends_with("/B/b.js"))
                    && ignored.load(Ordering::SeqCst) != 0
                    && ignored.fetch_add(1, Ordering::SeqCst) == 2
                {
                    println!("hold {p}");
                    tokio::time::sleep(std::time::Duration::from_millis(700)).await;
                    println!("release");
                }
                false
            })
        })),
    );
    let mut current: [Vec<String>; 3] = Default::default();
    for line in io::stdin().lock().lines() {
        let cmd = line.unwrap();
        let mut fields = cmd.split('|');
        match fields.next().unwrap() {
            "watch" => {
                let mut delta = |i: usize| {
                    let list: Vec<String> = fields
                        .next()
                        .unwrap()
                        .split(',')
                        .filter(|p| !p.is_empty())
                        .map(String::from)
                        .collect();
                    let prev = std::mem::replace(&mut current[i], list.clone());
                    let added = list
                        .iter()
                        .filter(|p| !prev.contains(p))
                        .cloned()
                        .map(InternedPath::from)
                        .collect::<Vec<_>>();
                    let removed = prev
                        .iter()
                        .filter(|p| !list.contains(p))
                        .cloned()
                        .map(InternedPath::from)
                        .collect::<Vec<_>>();
                    (added.into_iter(), removed.into_iter())
                };
                watcher
                    .watch(
                        delta(0),
                        delta(1),
                        delta(2),
                        start,
                        Box::new(Log),
                        Box::new(Log),
                    )
                    .await;
                if current.iter().all(Vec::is_empty) {
                    assert_eq!(watcher.index_sizes(), (0, 0));
                }
            }
            "begin" => start = SystemTime::now(),
            "arm" => armed.store(1, Ordering::SeqCst),
            "pause" => watcher.pause().unwrap(),
            "snapshot" => {
                let (files, dirs) = watcher.collect_time_info_entries();
                for (p, t) in files {
                    println!("file {p} {t:?}");
                }
                for (p, t) in dirs {
                    println!("dir {p} {t:?}");
                }
            }
            "drain" => {
                println!("pending {:?}", watcher.take_aggregated());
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
