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
        loop {
            engine.event_source.flush_plan().unwrap();
            while let Ok(e) = results.try_recv() {
                let deleted = |events: &EventBatch| {
                    events
                        .iter()
                        .filter(|ev| ev.kind == FsEventKind::Remove)
                        .count()
                };
                raw += deleted(&e.raw);
                deps += deleted(&e.dependencies);
                if engine.active_watch_batch.is_some() {
                    early += deleted(&e.raw);
                }
            }
            engine.flush_waiting_watch_dones();
            if complete.try_recv().is_ok() {
                break;
            }
            match rx.recv().await.unwrap() {
                EngineMsg::WatchItemReady { batch_id, item } => {
                    engine.on_watch_item_ready(batch_id, item)
                }
                EngineMsg::WatchBatchDone { batch_id, done } => {
                    engine.on_watch_batch_done(batch_id, done)
                }
                EngineMsg::ScanCompleted(s) => {
                    let ScanOutcome::Entries { dir_mtime, entries } = s.outcome else {
                        panic!("scan failed")
                    };
                    let mut events = vec![];
                    let mut effects = vec![];
                    let dw = &mut engine.dirs[s.dir_id];
                    assert!(dw.scan.matches_id(s.scan_id));
                    dw.apply_scan_entries(
                        s.mode,
                        dir_mtime,
                        entries,
                        false,
                        &mut events,
                        &mut effects,
                    );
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
            let watches = engine.event_source.watched_paths().len();
            println!(
                "graph {} raw={raw} deps={deps} early={early} {snapshot} watches={watches}",
                f.case
            );
        }
    }
    engine.event_source.close();
}
