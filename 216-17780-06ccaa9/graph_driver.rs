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
        let (done, mut complete) = oneshot::channel();
        engine.start_watch_batch(files, dirs, missing, f.start, done);
        let mut raw = Vec::new();
        let mut deps = Vec::new();
        let mut completed = false;
        loop {
            engine.event_source.flush_plan().unwrap();
            while let Ok(e) = results.try_recv() {
                for ev in e.raw.into_iter().chain(e.recovered) {
                    if i == 1 && !matches!(f.case, "withdraw" | "explicit") {
                        assert_eq!(ev.kind, FsEventKind::Remove);
                    }
                    if ev.kind == FsEventKind::Remove { raw.push(ev.path.as_str().to_owned()); }
                }
                for ev in e.dependencies {
                    if ev.kind == FsEventKind::Remove { deps.push(ev.path.as_str().to_owned()); }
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
        if i == 0 && f.case == "withdraw" {
            let mid = engine.logical_missing.values().next().unwrap().missing_dir_sub.unwrap();
            assert!(engine.dirs[engine.subs[mid].dir].nested_watching);
        }
        if i == 1 {
            if f.case == "switch" {
                assert_eq!(engine.logical_missing.len(), 1);
                assert!(engine.logical_missing.keys().all(|p| p.as_str().ends_with("/out/seed")));
            }
            if matches!(f.case, "withdraw" | "explicit") {
                assert!(engine.logical_missing.is_empty());
                assert_eq!(engine.logical_dirs.len(), 1);
            }
            let dirs = f.snapshot(graph::time_info::collect_time_info_draft(&engine).finalize());
            let watches = f.names(engine.event_source.watched_paths().into_iter().map(|p| p.as_str().to_owned()));
            println!("graph {} raw={:?} deps={:?} dirs={dirs:?} watches={watches:?}",
                f.case, f.names(raw.into_iter()), f.names(deps.into_iter()));
        }
    }
    engine.event_source.close();
}
