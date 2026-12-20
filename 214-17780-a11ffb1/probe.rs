#![allow(dead_code)]
include!("../src/lib.rs");

fn batch(i: usize, dir: &InternedPath) -> [(Vec<InternedPath>, Vec<InternedPath>); 3] {
    let mut args = std::array::from_fn(|_| (vec![], vec![]));
    if i == 0 {
        args[2].0.push(InternedPath::from(dir.join("seed")));
    } else {
        std::fs::create_dir(dir.as_path()).unwrap();
        args[1].0.push(dir.clone());
    }
    args
}

fn kind(events: &[FsEvent], dir: &InternedPath) -> String {
    let kinds: Vec<_> = events.iter().filter(|e| &e.path == dir).map(|e| e.kind).collect();
    format!("{kinds:?}")
}

fn present(entries: &TimeInfoEntries, dir: &InternedPath) -> bool {
    entries.iter().any(|(name, entry)| {
        name == dir.as_str() && matches!(entry, TimeInfoEntry::OnlySafeTimeEntry { .. })
    })
}

async fn legacy(dir: &InternedPath, start: SystemTime) {
    let ignored = Arc::new(IgnoredMatcher::new(FsWatcherIgnored::None));
    let state = SubscriptionState::new(Arc::new(WatcherManager::new(ignored, false)));
    for i in 0..2 {
        let [files, dirs, missing] = batch(i, dir);
        state.reset();
        let delta = state.update_with_start_time(files, dirs, missing, start).await.unwrap();
        let mut output: EventBatch = delta.attach_events.into_iter().map(|a| a.raw).collect();
        output.extend(scan::scan_directory_tree(&state.manager, delta.dirs_to_scan, true, None).await);
        state.manager.prune_deferred(delta.deferred_prune);
        if i == 1 {
            println!("legacy events={} present={}", kind(&output,dir),
                     present(&state.manager.collect_time_info_entries().1, dir));
        }
    }
}

#[cfg(review_head)]
include!("graph_driver.inc");

#[tokio::main(flavor = "current_thread")]
async fn main() {
    let temp = tempfile::tempdir().unwrap();
    let start = SystemTime::now() - std::time::Duration::from_secs(5);
    let path = |name: &str| InternedPath::from(temp.path().join(name).to_str().unwrap());
    legacy(&path("legacy"), start).await;
    #[cfg(review_head)]
    run_graph(&path("graph"), start).await;
}
