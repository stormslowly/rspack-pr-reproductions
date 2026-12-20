async fn run_graph(f: Fixture) {
    use graph::{
        EngineMsg, ScanOutcome, WatcherEngine, WeakEngineTx,
        event_source::native::NativeEventSource,
    };
    let (tx, mut rx) = mpsc::unbounded_channel();
    let (output, mut results) = mpsc::unbounded_channel();
    // Hold OS notifications separately to observe the registration transaction first.
    let (os, _pending) = mpsc::unbounded_channel();
    let source = NativeEventSource::new(Arc::new(move |event| {
        os.send(event).unwrap();
    }));
    let mut engine = WatcherEngine::new(
        f.ignored(),
        false,
        Box::new(source),
        WeakEngineTx::new(&tx),
        output,
    );
    for (i, (files, dirs, missing)) in f.batches.clone().into_iter().enumerate() {
        f.before(i);
        let (done, mut complete) = oneshot::channel();
        engine.start_watch_batch(files, dirs, missing, f.start, done);
        let mut raw = 0;
        let mut deps = 0;
        let mut early = 0;
        let mut completed = false;
        let mut changes = vec![];
        loop {
            engine.event_source.flush_plan().unwrap();
            while let Ok(e) = results.try_recv() {
                let deleted = |events: &EventBatch| {
                    events
                        .iter()
                        .filter(|ev| ev.kind == FsEventKind::Remove)
                        .count()
                };
                if i == 1 {
                    assert_eq!(deleted(&e.recovered), 0);
                    if f.case == "cold" {
                        for ev in e.raw.iter().chain(&e.dependencies) {
                            assert!(ev.path.as_str().ends_with("/x"));
                        }
                    }
                    if f.case == "recover-file" {
                        assert!(e.raw.iter().chain(&e.dependencies).chain(&e.recovered).all(|ev| !ev.path.as_str().ends_with("/out/x")));
                    }
                    if f.case == "recover-dir" {
                        for ev in e.raw.iter().chain(&e.recovered) {
                            if ev.path.as_str().ends_with("/out") {
                                changes.push(ev.kind);
                            }
                        }
                    }
                }
                raw += deleted(&e.raw);
                deps += deleted(&e.dependencies);
                if engine.active_watch_batch.is_some() {
                    early += deleted(&e.raw);
                }
            }
            engine.flush_waiting_watch_dones();
            completed |= complete.try_recv().is_ok();
            if completed && !engine.dirs.values().any(|node| node.scan.is_scanning()) {
                break;
            }
            match rx.recv().await.unwrap() {
                EngineMsg::WatchItemReady { batch_id, item } => {
                    engine.on_watch_item_ready(batch_id, item)
                }
                EngineMsg::WatchBatchDone { batch_id, ignored_demote_paths, done } => {
                    engine.on_watch_batch_done(batch_id, ignored_demote_paths, done)
                }
                EngineMsg::ScanCompleted(s) => {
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
                _ => panic!("unexpected message"),
            }
        }
        let snapshot = f.snapshot(
            i,
            graph::time_info::collect_time_info_draft(&engine).finalize(),
        );
        if i == 1 {
            if f.case == "recover-dir" {
                assert_eq!(changes, [FsEventKind::Change]);
                assert!(engine.dirs.values().all(|node| node.exists));
            }
            let paths = engine.event_source.watched_paths();
            if f.case == "rejected-parent" {
                for path in ["skip", "skip/leaf"] {
                    assert!(paths.iter().any(|p| p.as_str() == f.temp.path().join(path).to_str().unwrap()));
                }
            }
            let watches = paths.len();
            println!(
                "graph {} raw={raw} deps={deps} early={early} {snapshot} watches={watches}",
                f.case
            );
        }
    }
    engine.event_source.close();
}
