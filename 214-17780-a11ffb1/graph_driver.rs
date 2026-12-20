async fn run_graph(dir: &InternedPath, start: SystemTime) {
    use graph::{EngineMsg, ScanOutcome, WatcherEngine, WeakEngineTx,
                event_source::native::NativeEventSource};
    let (tx, mut rx) = mpsc::unbounded_channel();
    let (output, mut results) = mpsc::unbounded_channel();
    // Deliver the registration before processing any queued OS notifications.
    let (os, _pending) = mpsc::unbounded_channel();
    let source = NativeEventSource::new(Arc::new(move |event| { os.send(event).unwrap(); }));
    let mut engine = WatcherEngine::new(
        Arc::new(IgnoredMatcher::new(FsWatcherIgnored::None)),
        false, Box::new(source), WeakEngineTx::new(&tx), output,
    );
    for i in 0..2 {
        let [files, dirs, missing] = batch(i, dir);
        let (done, mut complete) = oneshot::channel();
        engine.start_watch_batch(files, dirs, missing, start, done);
        loop {
            engine.event_source.flush_plan().unwrap();
            engine.flush_waiting_watch_dones();
            if complete.try_recv().is_ok() { break; }
            let EngineMsg::ScanCompleted(s) = rx.recv().await.unwrap() else {
                panic!("unexpected message")
            };
            let mut events = vec![];
            let mut effects = vec![];
            let dw = &mut engine.dirs[s.dir_id];
            assert!(dw.scan.matches_id(s.scan_id));
            match s.outcome {
                ScanOutcome::Entries { dir_mtime, entries } => {
                    dw.apply_scan_entries(s.mode, dir_mtime, entries, false, &mut events, &mut effects);
                }
                ScanOutcome::Unreadable { gone } => {
                    assert!(gone);
                    dw.on_scan_unreadable(s.mode, gone, &mut events, &mut effects);
                }
                ScanOutcome::Aborted => panic!("scan failed"),
            }
            assert!(dw.scan.finish(s.scan_id, true).is_none());
            engine.scan_scheduler.on_finished();
            engine.event_source.on_scan_finished(s.dir_id);
            engine.dispatch_queue.extend(events);
            engine.apply_effects(effects);
            let batch = engine.drain_dispatch();
            engine.emit_resolved_if_any(batch);
        }
        let mut raw = vec![];
        let mut deps = vec![];
        while let Ok(e) = results.try_recv() {
            raw.extend(e.raw);
            raw.extend(e.recovered);
            deps.extend(e.dependencies);
        }
        let node = &engine.dirs[engine.dir_by_path[dir]];
        if i == 0 {
            assert!(!node.exists && node.os_watch.is_none() && !node.scan.is_initial());
        } else {
            let snapshot = graph::time_info::collect_time_info_draft(&engine).finalize();
            println!("graph raw={} deps={} present={} exists={} watched={} scanning={}",
                     kind(&raw, dir), kind(&deps, dir), present(&snapshot.1, dir),
                     node.exists, node.os_watch.is_some(), node.scan.is_scanning());
        }
    }
    engine.event_source.close();
}
