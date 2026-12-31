use rspack_paths::{AssertUtf8, InternedPath};
use rspack_util::fx_hash::FxHashSet;
use rspack_watcher::{
    EventAggregateHandler, EventHandler, FsWatcher, FsWatcherIgnored, FsWatcherOptions,
    TimeInfoEntry,
};
use std::{
    fs,
    iter::empty,
    sync::{Arc, Mutex},
    time::{Duration, SystemTime},
};
use tokio::time::sleep;

#[derive(Clone, Default)]
struct Trace(Arc<Mutex<Vec<String>>>);

fn name(path: &str) -> &str {
    path.rsplit('/').next().unwrap()
}

impl EventHandler for Trace {
    fn on_change(&self, path: String) -> rspack_error::Result<()> {
        self.0.lock().unwrap().push(format!("+{}", name(&path)));
        Ok(())
    }
    fn on_context_remove(&self, path: String) -> rspack_error::Result<()> {
        self.0
            .lock()
            .unwrap()
            .push(format!("unlink:{}", name(&path)));
        Ok(())
    }
    fn on_delete(&self, path: String) -> rspack_error::Result<()> {
        self.0.lock().unwrap().push(format!("-{}", name(&path)));
        Ok(())
    }
}

impl EventAggregateHandler for Trace {
    fn on_event_handle(&self, changes: FxHashSet<String>, removals: FxHashSet<String>) {
        let mut batch = String::from("batch");
        for p in changes {
            batch.push_str(&format!("+{}", name(&p)));
        }
        for p in removals {
            batch.push_str(&format!("-{}", name(&p)));
        }
        self.0.lock().unwrap().push(batch);
    }

    fn on_error(&self, error: rspack_error::Error) {
        eprintln!("{error}");
        std::process::exit(1);
    }
}

#[tokio::main(flavor = "current_thread")]
async fn main() {
    let timeout = std::env::args().nth(1).unwrap().parse().unwrap();
    let tmp = tempfile::tempdir().unwrap();
    let root = tmp.path().canonicalize().unwrap().assert_utf8().join("ctx");
    fs::create_dir(&root).unwrap();
    let mut src = InternedPath::from(root.join("a.js"));
    let mut dst = InternedPath::from(root.join("b.js"));
    fs::write(src.as_str(), "export default 42").unwrap();
    let watcher = FsWatcher::new(
        FsWatcherOptions {
            aggregate_timeout: Some(timeout),
            ..Default::default()
        },
        FsWatcherIgnored::None,
    );
    let trace = Trace::default();
    watcher
        .watch(
            (empty(), empty()),
            (std::iter::once(InternedPath::from(root)), empty()),
            (empty(), empty()),
            SystemTime::now(),
            Box::new(trace.clone()),
            Box::new(trace.clone()),
        )
        .await;
    sleep(Duration::from_millis(100)).await;
    trace.0.lock().unwrap().clear();
    for _ in 0..32 {
        fs::rename(src.as_str(), dst.as_str()).unwrap();
        sleep(Duration::from_millis(60)).await;
        let files = watcher.collect_time_info_entries().0;
        assert!(
            !files
                .iter()
                .any(|(p, e)| p == src.as_str() && matches!(e, TimeInfoEntry::Entry { .. }))
        );
        assert!(
            files
                .iter()
                .any(|(p, e)| p == dst.as_str() && matches!(e, TimeInfoEntry::Entry { .. }))
        );
        println!("{:?}", std::mem::take(&mut *trace.0.lock().unwrap()));
        std::mem::swap(&mut src, &mut dst);
    }
    watcher.close().await.unwrap();
}
