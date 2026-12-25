use rspack_paths::{AssertUtf8, InternedPath};
use rspack_util::fx_hash::FxHashSet;
use rspack_watcher::{EventAggregateHandler, EventHandler, FsWatcher, FsWatcherIgnored};
use std::{
    fs,
    iter::empty,
    time::{Duration, Instant, SystemTime},
};
use tokio::{
    sync::mpsc,
    time::{sleep, timeout},
};

struct Events(mpsc::UnboundedSender<String>);
impl EventHandler for Events {
    fn on_change(&self, path: String) -> rspack_error::Result<()> {
        self.0.send(path).unwrap();
        Ok(())
    }
}
impl EventAggregateHandler for Events {
    fn on_event_handle(&self, _: FxHashSet<String>, _: FxHashSet<String>) {}
    fn on_error(&self, e: rspack_error::Error) {
        eprintln!("{e}");
        std::process::exit(1);
    }
}

#[tokio::main(flavor = "current_thread")]
async fn main() {
    let n = std::env::args().nth(1).unwrap().parse::<usize>().unwrap();
    let tmp = tempfile::tempdir().unwrap();
    let root = tmp.path().canonicalize().unwrap().assert_utf8();
    let dirs: Vec<_> = (0..=n)
        .map(|i| {
            let p = root.join(format!("package-{i}"));
            fs::create_dir(&p).unwrap();
            InternedPath::from(p)
        })
        .collect();
    let active = root.join("package-0");
    let watcher = FsWatcher::new(Default::default(), FsWatcherIgnored::None);
    let (tx, mut rx) = mpsc::unbounded_channel();
    watcher
        .watch(
            (empty(), empty()),
            (dirs.into_iter(), empty()),
            (empty(), empty()),
            SystemTime::now() + Duration::from_secs(60),
            Box::new(Events(tx.clone())),
            Box::new(Events(tx)),
        )
        .await;
    for i in 0..4 {
        let paths: Vec<_> = (0..256)
            .map(|k| active.join(format!("{i}-{k}.js")))
            .collect();
        let mut missing: FxHashSet<String> = paths.iter().map(|p| p.to_string()).collect();
        let start = Instant::now();
        for file in &paths {
            fs::write(file, "x").unwrap();
        }
        let writes = start.elapsed().as_micros();
        timeout(Duration::from_secs(30), async {
            while !missing.is_empty() {
                missing.remove(&rx.recv().await.unwrap());
            }
        })
        .await
        .unwrap();
        println!("{writes} {}", start.elapsed().as_micros());
        sleep(Duration::from_millis(150)).await;
    }
    watcher.close().await.unwrap();
}
