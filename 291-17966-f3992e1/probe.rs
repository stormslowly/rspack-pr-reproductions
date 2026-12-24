use rspack_paths::{AssertUtf8, InternedPath};
use rspack_util::fx_hash::FxHashSet;
use rspack_watcher::{
    EventAggregateHandler, EventHandler, FsWatcher, FsWatcherIgnored, FsWatcherOptions,
    TimeInfoEntry,
};
use std::{
    fs,
    sync::{Arc, Mutex},
    time::{Duration, SystemTime},
};
use tokio::time::{Instant, sleep};

use std::sync::atomic::{AtomicBool, Ordering};
static BLOCKED: AtomicBool = AtomicBool::new(false);
struct SlowLogger;

impl log::Log for SlowLogger {
    fn enabled(&self, _: &log::Metadata<'_>) -> bool {
        true
    }
    fn flush(&self) {}
    fn log(&self, record: &log::Record<'_>) {
        if record.target() == "notify::fsevent"
            && record.args().to_string().contains("/d3/marker")
            && !BLOCKED.swap(true, Ordering::SeqCst)
        {
            // Delay the real FSEvents thread in the preceding callback. No event is filtered or injected.
            std::thread::sleep(Duration::from_millis(1800));
        }
    }
}

#[derive(Clone, Default)]
struct Events(Arc<Mutex<Vec<String>>>);

impl Events {
    fn push(&self, kind: &str, file: String) {
        let dir = file.rsplit('/').nth(1).unwrap();
        self.0.lock().unwrap().push(format!("{kind}:{dir}"));
    }
    fn saw(&self, message: &str) -> bool {
        self.0.lock().unwrap().iter().any(|s| s == message)
    }
}

impl EventAggregateHandler for Events {
    fn on_event_handle(&self, changed: FxHashSet<String>, deleted: FxHashSet<String>) {
        for file in changed {
            self.push("aggChanged", file);
        }
        for file in deleted {
            self.push("aggDeleted", file);
        }
    }

    fn on_error(&self, err: rspack_error::Error) {
        self.0.lock().unwrap().push(format!("error:{err}"));
    }
}

impl EventHandler for Events {
    fn on_change(&self, file: String) -> rspack_error::Result<()> {
        self.push("changed", file);
        Ok(())
    }
    fn on_delete(&self, file: String) -> rspack_error::Result<()> {
        self.push("deleted", file);
        Ok(())
    }
}

#[tokio::main(flavor = "current_thread")]
async fn main() {
    log::set_logger(&SlowLogger).unwrap();
    log::set_max_level(log::LevelFilter::Trace);
    let n: usize = std::env::args().nth(1).unwrap().parse().unwrap();
    let temp = tempfile::tempdir().unwrap();
    let outer = temp.path().canonicalize().unwrap().assert_utf8();
    let root = outer.join("src");
    fs::create_dir(&root).unwrap();
    let widen = std::env::args().nth(3).unwrap() == "widen";
    let mut files = Vec::new();
    for i in 0..=n {
        let dir = if i == n && widen {
            outer.join("other")
        } else {
            root.join(format!("d{i}"))
        };
        fs::create_dir(&dir).unwrap();
        let file = dir.join("index.js");
        fs::write(&file, "old").unwrap();
        fs::File::open(&file)
            .unwrap()
            .set_modified(SystemTime::now() - Duration::from_secs(60))
            .unwrap();
        files.push(InternedPath::from(&file));
    }
    let watcher = FsWatcher::new(
        FsWatcherOptions {
            aggregate_timeout: Some(30),
            ..Default::default()
        },
        FsWatcherIgnored::None,
    );
    let events = Events::default();
    let start = SystemTime::now();
    let add = |items: &[InternedPath]| {
        watcher.watch(
            (items.iter().cloned(), std::iter::empty()),
            (std::iter::empty(), std::iter::empty()),
            (std::iter::empty(), std::iter::empty()),
            start,
            Box::new(events.clone()),
            Box::new(events.clone()),
        )
    };
    add(&files[..n]).await;
    sleep(Duration::from_millis(150)).await;
    let snapshot = || {
        watcher
            .collect_time_info_entries()
            .0
            .into_iter()
            .find(|(p, _)| p == files[0].as_str())
            .unwrap()
            .1
    };
    let before = snapshot();
    assert!(matches!(before, TimeInfoEntry::Entry { .. }));
    events.0.lock().unwrap().clear();
    fs::write(root.join("d3/marker"), "marker").unwrap();
    let deadline = Instant::now() + Duration::from_secs(10);
    while !BLOCKED.load(Ordering::SeqCst) {
        assert!(Instant::now() < deadline, "marker never arrived");
        sleep(Duration::from_millis(5)).await;
    }

    let old_time = fs::metadata(files[0].as_str()).unwrap().modified().unwrap();
    fs::create_dir(root.join("replacement")).unwrap();
    let new_file = root.join("replacement/index.js");
    fs::write(&new_file, "new contents").unwrap();
    let preserve = std::env::args().nth(2).unwrap() == "preserve";
    if preserve {
        fs::File::open(&new_file)
            .unwrap()
            .set_modified(old_time)
            .unwrap();
    }
    assert_eq!(
        fs::metadata(&new_file).unwrap().modified().unwrap() == old_time,
        preserve
    );
    fs::rename(root.join("d0"), root.join("backup")).unwrap();
    fs::rename(root.join("replacement"), root.join("d0")).unwrap();
    sleep(Duration::from_millis(600)).await;
    let begin = Instant::now();
    add(&files[n..]).await;
    if widen {
        assert!(
            begin.elapsed() > Duration::from_millis(500),
            "stream did not wait on the marker"
        );
    }
    sleep(Duration::from_millis(120)).await;
    fs::write(files[1].as_str(), "new").unwrap();

    let deadline = Instant::now() + Duration::from_secs(8);
    while !events.saw("aggChanged:d1") {
        assert!(Instant::now() < deadline, "control edit not delivered");
        sleep(Duration::from_millis(20)).await;
    }
    sleep(Duration::from_millis(200)).await;
    if !events.saw("aggChanged:d0") {
        sleep(Duration::from_secs(3)).await;
        fs::write(files[2].as_str(), "second control").unwrap();
        let deadline = Instant::now() + Duration::from_secs(8);
        while !events.saw("aggChanged:d2") {
            assert!(
                Instant::now() < deadline,
                "second control edit not delivered"
            );
            sleep(Duration::from_millis(20)).await;
        }
        sleep(Duration::from_millis(500)).await;
    }
    let after = snapshot();
    assert_eq!(
        fs::read_to_string(files[0].as_str()).unwrap(),
        "new contents"
    );
    watcher.close().await.unwrap();
    println!(
        "unchanged={} {:?}",
        before == after,
        events.0.lock().unwrap()
    );
}
