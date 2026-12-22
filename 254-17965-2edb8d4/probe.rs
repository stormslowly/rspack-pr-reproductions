use rspack_paths::{AssertUtf8, InternedPath};
use rspack_util::fx_hash::FxHashSet;
use rspack_watcher::{
    EventAggregateHandler, EventHandler, FsWatcher, FsWatcherIgnored, FsWatcherOptions,
};
use std::{
    fs,
    iter::empty,
    time::{Duration, Instant, SystemTime},
};

struct Sink;
impl EventHandler for Sink {}
impl EventAggregateHandler for Sink {
    fn on_event_handle(&self, _: FxHashSet<String>, _: FxHashSet<String>) {}
    fn on_error(&self, e: rspack_error::Error) {
        panic!("{e:?}")
    }
}

#[tokio::main(flavor = "current_thread")]
async fn main() {
    let count: usize = std::env::args().nth(1).unwrap().parse().unwrap();
    let tmp = tempfile::tempdir().unwrap();
    let root = tmp.path().canonicalize().unwrap().assert_utf8();
    let dirs: Vec<_> = (0..count)
        .map(|i| {
            let dir = root.join(i.to_string());
            fs::create_dir(&dir).unwrap();
            InternedPath::from(&dir)
        })
        .collect();
    let watcher = FsWatcher::new(FsWatcherOptions::default(), FsWatcherIgnored::None);
    let start_time = SystemTime::now() + Duration::from_secs(60);
    let start = Instant::now();
    watcher
        .watch(
            (empty(), empty()),
            (dirs.into_iter(), empty()),
            (empty(), empty()),
            start_time,
            Box::new(Sink),
            Box::new(Sink),
        )
        .await;
    let elapsed = start.elapsed().as_secs_f64() * 1000.0;
    assert_eq!(watcher.index_sizes().1, count);
    assert_eq!(watcher.collect_time_info_entries().1.len(), count);
    watcher.close().await.unwrap();
    println!("{elapsed:.2}");
}
